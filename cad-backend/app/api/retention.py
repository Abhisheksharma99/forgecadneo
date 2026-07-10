"""
Admin API for retention email system -- trigger, preview, and monitor
automated lifecycle emails.
"""
from __future__ import annotations
import logging
from typing import Optional
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.database import get_db
from app.core.security import get_current_admin_user
from app.models.user import User
from app.models.credit import UserCredit, CreditTransaction
from app.models.email_event import EmailEvent
from app.services.retention_email_service import (
    process_retention_emails,
    send_welcome_email,
    send_first_generation_followup,
    send_credits_remaining_reminder,
    send_credits_exhausted_email,
    send_feedback_request_email,
    send_win_back_email,
    SUBJECT_VARIANTS,
    _pick_variant,
    _ACTIVITY_TX_TYPES,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/retention", tags=["retention"])


# -- Schemas -----------------------------------------------------------------

class RetentionBatchResult(BaseModel):
    welcome: int = 0
    first_generation: int = 0
    credits_remaining: int = 0
    credits_exhausted: int = 0
    feedback_request: int = 0
    win_back: int = 0
    errors: int = 0


class RetentionDashboard(BaseModel):
    total_users: int
    verified_users: int
    users_with_generations: int
    users_zero_credits: int
    free_tier_users: int
    pro_tier_users: int
    enterprise_tier_users: int
    emails_sent_last_7d: dict
    ab_variant_distribution: dict


class ManualSendRequest(BaseModel):
    user_email: str
    email_type: str = Field(..., description="welcome | first_generation | credits_remaining | credits_exhausted | feedback_request | win_back")


class ManualSendResponse(BaseModel):
    success: bool
    email_type: str
    user_email: str
    variant: str
    message: str


# -- Endpoints ---------------------------------------------------------------

@router.post("/run-batch", response_model=RetentionBatchResult)
async def run_retention_batch(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Manually trigger the retention email batch processor.
    In production, this runs on a cron schedule (every hour).
    Useful for testing or catching up after downtime.
    """
    result = await process_retention_emails(db)
    return RetentionBatchResult(**result)


@router.post("/send-manual", response_model=ManualSendResponse)
async def send_manual_retention_email(
    req: ManualSendRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Manually send a specific retention email to a specific user.
    Bypasses trigger conditions -- useful for testing and one-off sends.
    """
    user = db.query(User).filter(User.email == req.user_email).first()
    if not user:
        raise HTTPException(status_code=404, detail=f"User not found: {req.user_email}")

    email_funcs = {
        "welcome": send_welcome_email,
        "first_generation": send_first_generation_followup,
        "credits_remaining": send_credits_remaining_reminder,
        "credits_exhausted": send_credits_exhausted_email,
        "feedback_request": send_feedback_request_email,
        "win_back": send_win_back_email,
    }

    func = email_funcs.get(req.email_type)
    if not func:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid email_type. Must be one of: {list(email_funcs.keys())}",
        )

    success = await func(user, db)
    variant = _pick_variant(str(user.id), req.email_type)

    return ManualSendResponse(
        success=success,
        email_type=req.email_type,
        user_email=user.email,
        variant=variant,
        message="Sent successfully" if success else "Failed to send (check logs)",
    )


@router.get("/dashboard", response_model=RetentionDashboard)
def retention_dashboard(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """
    Get retention email metrics dashboard.
    Shows user funnel stats and email send counts.
    """
    now = datetime.utcnow()
    week_ago = now - timedelta(days=7)

    # User funnel stats
    total_users = db.query(User).filter(User.role == "member").count()
    verified_users = db.query(User).filter(User.role == "member", User.is_verified == True).count()

    users_with_gens = (
        db.query(sqlfunc.count(sqlfunc.distinct(CreditTransaction.user_id)))
        .filter(CreditTransaction.transaction_type.in_(_ACTIVITY_TX_TYPES))
        .scalar()
    )

    users_zero_credits = (
        db.query(UserCredit)
        .filter(UserCredit.total_credits <= UserCredit.used_credits)
        .count()
    )

    free_users = db.query(User).filter(User.subscription_tier == "free", User.role == "member").count()
    pro_users = db.query(User).filter(User.subscription_tier == "pro", User.role == "member").count()
    ent_users = db.query(User).filter(User.subscription_tier == "enterprise", User.role == "member").count()

    # Email send counts (last 7 days) via EmailEvent
    email_types = ["welcome", "first_generation", "credits_remaining", "credits_exhausted", "feedback_request", "win_back"]
    emails_sent = {}
    for etype in email_types:
        count = (
            db.query(EmailEvent)
            .filter(
                EmailEvent.email_type == etype,
                EmailEvent.sent_at >= week_ago,
            )
            .count()
        )
        emails_sent[etype] = count

    # A/B variant distribution (all time) via EmailEvent
    ab_dist = {}
    for etype in email_types:
        variant_counts = {}
        for variant in ["A", "B"]:
            variant_counts[variant] = (
                db.query(EmailEvent)
                .filter(
                    EmailEvent.email_type == etype,
                    EmailEvent.ab_variant == variant,
                )
                .count()
            )
        ab_dist[etype] = variant_counts

    return RetentionDashboard(
        total_users=total_users,
        verified_users=verified_users,
        users_with_generations=users_with_gens or 0,
        users_zero_credits=users_zero_credits,
        free_tier_users=free_users,
        pro_tier_users=pro_users,
        enterprise_tier_users=ent_users,
        emails_sent_last_7d=emails_sent,
        ab_variant_distribution=ab_dist,
    )


@router.get("/preview-subjects")
def preview_subject_lines(
    admin: User = Depends(get_current_admin_user),
):
    """Preview all A/B subject line variants for each email type."""
    return {
        email_type: {
            "variant_a": variants["A"],
            "variant_b": variants["B"],
        }
        for email_type, variants in SUBJECT_VARIANTS.items()
    }


@router.get("/email-log")
def get_retention_email_log(
    email_type: Optional[str] = Query(None, description="Filter by type: welcome, first_generation, etc."),
    limit: int = Query(50, le=200),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get log of sent retention emails with filtering."""
    q = db.query(EmailEvent)

    if email_type:
        q = q.filter(EmailEvent.email_type == email_type)

    logs = q.order_by(EmailEvent.sent_at.desc()).limit(limit).all()

    return [
        {
            "email": l.recipient_email,
            "email_type": l.email_type,
            "status": l.status,
            "variant": l.ab_variant,
            "subject": l.subject,
            "sent_at": l.sent_at.isoformat() if l.sent_at else None,
        }
        for l in logs
    ]
