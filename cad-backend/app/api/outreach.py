"""
Admin outreach API — send personalized feedback & credit-offer emails to users
"""
from __future__ import annotations
import asyncio
import logging
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.database import get_db
from app.core.security import get_current_admin_user
from app.models.user import User
from app.models.credit import UserCredit
from app.models.outreach import OutreachCampaign, OutreachLog
from app.services.email_service import send_feedback_outreach_email
from app.services.credit_service import grant_credits, get_credit_balance

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/outreach", tags=["outreach"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class OutreachRequest(BaseModel):
    campaign_name: str = Field("Feedback & Credits Outreach", max_length=255)
    bonus_credits: int = Field(5, ge=0, le=100, description="Credits to grant each user")
    tier_filter: Optional[str] = Field(None, description="Filter by tier: free, pro, enterprise, or null for all")
    verified_only: bool = Field(True, description="Only email verified users")
    grant_credits_immediately: bool = Field(True, description="Grant bonus credits when email is sent (vs. manually later)")
    dry_run: bool = Field(False, description="Preview who would receive emails without sending")


class OutreachUserPreview(BaseModel):
    email: str
    username: str
    full_name: Optional[str]
    tier: str
    credits_remaining: int


class OutreachPreviewResponse(BaseModel):
    total_users: int
    users: list[OutreachUserPreview]


class OutreachResultItem(BaseModel):
    email: str
    username: str
    sent: bool
    credits_granted: int
    error: Optional[str] = None


class OutreachResponse(BaseModel):
    campaign_id: str
    campaign_name: str
    total_sent: int
    total_failed: int
    bonus_credits_per_user: int
    results: list[OutreachResultItem]


# ── Helpers ──────────────────────────────────────────────────────────────────

def _query_target_users(db: Session, tier_filter: Optional[str], verified_only: bool):
    """Build query for target users with their credit balance."""
    q = db.query(User, UserCredit).outerjoin(
        UserCredit, User.id == UserCredit.user_id
    ).filter(User.is_active == True)

    if verified_only:
        q = q.filter(User.is_verified == True)

    if tier_filter:
        q = q.filter(User.subscription_tier == tier_filter)

    # Exclude admin/super_admin from outreach
    q = q.filter(User.role == "member")

    return q.order_by(User.created_at.asc()).all()


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/preview", response_model=OutreachPreviewResponse)
def preview_outreach(
    req: OutreachRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Preview which users would receive the outreach email (dry run)."""
    rows = _query_target_users(db, req.tier_filter, req.verified_only)

    users = []
    for user, credit in rows:
        remaining = 0
        if credit:
            remaining = credit.total_credits - credit.used_credits
        users.append(OutreachUserPreview(
            email=user.email,
            username=user.username,
            full_name=user.full_name,
            tier=user.subscription_tier or "free",
            credits_remaining=remaining,
        ))

    return OutreachPreviewResponse(total_users=len(users), users=users)


@router.post("/send", response_model=OutreachResponse)
async def send_outreach(
    req: OutreachRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Send personalized feedback outreach emails to matching users.
    Optionally grants bonus credits immediately.
    """
    rows = _query_target_users(db, req.tier_filter, req.verified_only)

    if not rows:
        raise HTTPException(status_code=404, detail="No users match the given filters")

    # Dry run — just return preview
    if req.dry_run:
        users = []
        for user, credit in rows:
            remaining = (credit.total_credits - credit.used_credits) if credit else 0
            users.append(OutreachResultItem(
                email=user.email,
                username=user.username,
                sent=False,
                credits_granted=0,
                error="dry_run",
            ))
        return OutreachResponse(
            campaign_id="dry-run",
            campaign_name=req.campaign_name,
            total_sent=0,
            total_failed=0,
            bonus_credits_per_user=req.bonus_credits,
            results=users,
        )

    # Create campaign record
    campaign = OutreachCampaign(
        name=req.campaign_name,
        campaign_type="feedback",
        subject=f"Feedback outreach (+{req.bonus_credits} credits)" if req.bonus_credits > 0 else "Feedback outreach",
        bonus_credits=req.bonus_credits,
        target_tier=req.tier_filter,
        target_verified_only=req.verified_only,
        created_by=admin.id,
    )
    db.add(campaign)
    db.flush()  # Get campaign.id

    results = []
    total_sent = 0
    total_failed = 0

    for user, credit in rows:
        remaining = (credit.total_credits - credit.used_credits) if credit else 0

        # Send email
        success = await send_feedback_outreach_email(
            email=user.email,
            username=user.full_name or user.username,
            tier=user.subscription_tier or "free",
            credits_remaining=remaining,
            bonus_credits=req.bonus_credits,
        )

        credits_granted = 0

        if success:
            total_sent += 1
            # Grant bonus credits immediately if configured
            if req.grant_credits_immediately and req.bonus_credits > 0:
                grant_credits(
                    db, user.id, req.bonus_credits, admin.id,
                    description=f"Feedback outreach bonus — {req.bonus_credits} credits",
                )
                credits_granted = req.bonus_credits
        else:
            total_failed += 1

        # Log individual send
        log = OutreachLog(
            campaign_id=campaign.id,
            user_id=user.id,
            email=user.email,
            status="sent" if success else "failed",
            error=None if success else "brevo_api_failure",
            credits_granted=credits_granted,
        )
        db.add(log)

        results.append(OutreachResultItem(
            email=user.email,
            username=user.username,
            sent=success,
            credits_granted=credits_granted,
            error=None if success else "Failed to send via Brevo",
        ))

        # Small delay between emails to respect Brevo rate limits
        if total_sent % 10 == 0 and total_sent > 0:
            await asyncio.sleep(1)

    # Update campaign stats
    campaign.total_sent = total_sent
    campaign.total_failed = total_failed
    db.commit()

    return OutreachResponse(
        campaign_id=str(campaign.id),
        campaign_name=campaign.name,
        total_sent=total_sent,
        total_failed=total_failed,
        bonus_credits_per_user=req.bonus_credits,
        results=results,
    )


@router.get("/campaigns")
def list_campaigns(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List past outreach campaigns with stats."""
    campaigns = (
        db.query(OutreachCampaign)
        .order_by(OutreachCampaign.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": str(c.id),
            "name": c.name,
            "campaign_type": c.campaign_type,
            "bonus_credits": c.bonus_credits,
            "target_tier": c.target_tier,
            "total_sent": c.total_sent,
            "total_failed": c.total_failed,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in campaigns
    ]


@router.get("/campaigns/{campaign_id}/logs")
def get_campaign_logs(
    campaign_id: str,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get per-user send logs for a campaign."""
    logs = (
        db.query(OutreachLog)
        .filter(OutreachLog.campaign_id == campaign_id)
        .order_by(OutreachLog.sent_at.asc())
        .all()
    )
    return [
        {
            "email": l.email,
            "status": l.status,
            "credits_granted": l.credits_granted,
            "error": l.error,
            "sent_at": l.sent_at.isoformat() if l.sent_at else None,
        }
        for l in logs
    ]
