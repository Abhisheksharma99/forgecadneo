"""
Admin panel API endpoints
"""
from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.database import get_db
from app.core.security import get_current_admin_user
from app.models.user import User
from app.models.credit import UserCredit, CreditTransaction
from app.models.activity import ActivityLog
from app.services.credit_service import grant_credits, get_credit_balance, initialize_user_credits
from app.schemas.credit import GrantCreditsRequest
from app.services.activity_service import log_activity
from app.schemas.admin import (
    AdminUserResponse,
    UpdateTierRequest,
    ToggleStatusRequest,
    ToggleAdminRequest,
    AdminStatsResponse,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/users", response_model=list[AdminUserResponse])
def list_users(
    search: str = Query(None),
    tier: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List all users with credit info. Supports search, tier filter, and pagination."""
    q = db.query(User)

    if search:
        like = f"%{search}%"
        q = q.filter((User.email.ilike(like)) | (User.username.ilike(like)))

    if tier:
        q = q.filter(User.subscription_tier == tier)

    q = q.order_by(User.created_at.desc())
    total = q.count()
    users = q.offset((page - 1) * page_size).limit(page_size).all()

    result = []
    for u in users:
        bal = get_credit_balance(db, u.id)
        result.append(AdminUserResponse(
            id=u.id,
            email=u.email,
            username=u.username,
            full_name=u.full_name,
            is_active=u.is_active,
            is_verified=u.is_verified,
            is_admin=getattr(u, 'is_admin', False),
            subscription_tier=u.subscription_tier,
            created_at=u.created_at,
            last_login=u.last_login,
            total_credits=bal["total_credits"],
            used_credits=bal["used_credits"],
            remaining_credits=bal["remaining"],
        ))

    return result


@router.patch("/users/{user_id}/tier")
def update_tier(
    user_id: str,
    body: UpdateTierRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Change a user's subscription tier."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    old_tier = user.subscription_tier
    user.subscription_tier = body.tier
    db.commit()
    log_activity(db, admin.id, "change_tier", "user", user.id, {"old_tier": old_tier, "new_tier": body.tier})
    return {"message": f"Tier updated to {body.tier}"}


@router.patch("/users/{user_id}/status")
def toggle_status(
    user_id: str,
    body: ToggleStatusRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Enable or disable a user."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if str(user.id) == str(admin.id):
        raise HTTPException(status_code=400, detail="Cannot disable yourself")

    user.is_active = body.is_active
    db.commit()
    log_activity(db, admin.id, "toggle_status", "user", user.id, {"is_active": body.is_active})
    return {"message": f"User {'enabled' if body.is_active else 'disabled'}"}


@router.patch("/users/{user_id}/admin")
def toggle_admin(
    user_id: str,
    body: ToggleAdminRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Grant or revoke admin access."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if str(user.id) == str(admin.id):
        raise HTTPException(status_code=400, detail="Cannot change your own admin status")

    user.is_admin = body.is_admin
    db.commit()
    return {"message": f"Admin {'granted' if body.is_admin else 'revoked'}"}


@router.post("/users/{user_id}/credits")
def admin_grant_credits(
    user_id: str,
    body: GrantCreditsRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Grant credits to a user."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    result = grant_credits(db, user.id, body.amount, admin.id, body.description)
    log_activity(db, admin.id, "grant_credits", "user", user.id, {"amount": body.amount, "description": body.description})
    return {"message": f"Granted {body.amount} credits", **result}


@router.get("/activity-logs")
def get_activity_logs(
    user_id: str = Query(None),
    action: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get activity logs with filters."""
    q = db.query(ActivityLog)

    if user_id:
        q = q.filter(ActivityLog.user_id == user_id)
    if action:
        q = q.filter(ActivityLog.action == action)

    q = q.order_by(ActivityLog.created_at.desc())
    logs = q.offset((page - 1) * page_size).limit(page_size).all()

    result = []
    for log in logs:
        # Look up username
        user = db.query(User.username).filter(User.id == log.user_id).first()
        result.append({
            "id": str(log.id),
            "user_id": str(log.user_id) if log.user_id else None,
            "username": user.username if user else None,
            "action": log.action,
            "resource_type": log.resource_type,
            "resource_id": str(log.resource_id) if log.resource_id else None,
            "details": log.details,
            "ip_address": str(log.ip_address) if log.ip_address else None,
            "created_at": log.created_at.isoformat() if log.created_at else None,
        })

    return result


@router.get("/stats", response_model=AdminStatsResponse)
def get_stats(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Dashboard statistics."""
    total_users = db.query(sqlfunc.count(User.id)).scalar() or 0
    verified_users = db.query(sqlfunc.count(User.id)).filter(User.is_verified == True).scalar() or 0
    active_users = db.query(sqlfunc.count(User.id)).filter(User.is_active == True).scalar() or 0

    total_granted = (
        db.query(sqlfunc.coalesce(sqlfunc.sum(CreditTransaction.amount), 0))
        .filter(CreditTransaction.amount > 0)
        .scalar()
    ) or 0

    total_used = (
        db.query(sqlfunc.coalesce(sqlfunc.sum(sqlfunc.abs(CreditTransaction.amount)), 0))
        .filter(CreditTransaction.amount < 0)
        .scalar()
    ) or 0

    # Tier breakdown
    tier_rows = (
        db.query(User.subscription_tier, sqlfunc.count(User.id))
        .group_by(User.subscription_tier)
        .all()
    )
    tier_breakdown = {tier: count for tier, count in tier_rows}

    return AdminStatsResponse(
        total_users=total_users,
        verified_users=verified_users,
        active_users=active_users,
        total_credits_granted=total_granted,
        total_credits_used=total_used,
        tier_breakdown=tier_breakdown,
    )
