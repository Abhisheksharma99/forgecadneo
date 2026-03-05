"""
Admin panel API endpoints
"""
from __future__ import annotations
import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, BackgroundTasks, status
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.database import get_db
from app.core.security import get_current_admin_user, get_super_admin_user, hash_password
from app.models.user import User, RefreshToken
from app.models.organization import Organization, OrganizationMember
from app.models.credit import UserCredit, CreditTransaction
from app.models.activity import ActivityLog
from app.services.credit_service import grant_credits, get_credit_balance, initialize_user_credits, provision_tier_credits
from app.schemas.credit import GrantCreditsRequest
from app.services.activity_service import log_activity
from app.services.email_service import send_admin_created_account_email
from app.services.org_service import add_member
from app.schemas.admin import (
    AdminUserResponse,
    AdminCreateUserRequest,
    AdminCreateUserResponse,
    AdminEditUserRequest,
    AdminResetPasswordRequest,
    AdminResetPasswordResponse,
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
        # Get org name if member of one
        org_name = None
        membership = db.query(OrganizationMember).filter(OrganizationMember.user_id == u.id).first()
        if membership:
            org = db.query(Organization).filter(Organization.id == membership.org_id).first()
            if org:
                org_name = org.name

        result.append(AdminUserResponse(
            id=u.id,
            email=u.email,
            username=u.username,
            full_name=u.full_name,
            phone=getattr(u, 'phone', None),
            company=getattr(u, 'company', None),
            job_title=getattr(u, 'job_title', None),
            is_active=u.is_active,
            is_verified=u.is_verified,
            is_admin=getattr(u, 'is_admin', False),
            role=getattr(u, 'role', 'member'),
            must_change_password=getattr(u, 'must_change_password', False) or False,
            locked_until=getattr(u, 'locked_until', None),
            subscription_tier=u.subscription_tier,
            created_at=u.created_at,
            last_login=u.last_login,
            total_credits=bal["total_credits"],
            used_credits=bal["used_credits"],
            remaining_credits=bal["remaining"],
            org_name=org_name,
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

    # Auto-provision credits for the new tier
    provision_result = provision_tier_credits(db, user.id, body.tier, admin_id=admin.id)

    log_activity(db, admin.id, "change_tier", "user", user.id, {
        "old_tier": old_tier,
        "new_tier": body.tier,
        "credits_provisioned": provision_result["credits_granted"] if provision_result else 0,
    })

    msg = f"Tier updated to {body.tier}"
    if provision_result:
        msg += f" — {provision_result['credits_granted']} credits auto-provisioned"
    return {"message": msg, "credits_provisioned": provision_result}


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
    resource_type: str = Query(None),
    start_date: str = Query(None, description="ISO date string"),
    end_date: str = Query(None, description="ISO date string"),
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
    if resource_type:
        q = q.filter(ActivityLog.resource_type == resource_type)
    if start_date:
        try:
            sd = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
            q = q.filter(ActivityLog.created_at >= sd)
        except ValueError:
            pass
    if end_date:
        try:
            ed = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
            q = q.filter(ActivityLog.created_at <= ed)
        except ValueError:
            pass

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

    total_orgs = db.query(sqlfunc.count(Organization.id)).scalar() or 0

    return AdminStatsResponse(
        total_users=total_users,
        verified_users=verified_users,
        active_users=active_users,
        total_credits_granted=total_granted,
        total_credits_used=total_used,
        tier_breakdown=tier_breakdown,
        total_organizations=total_orgs,
    )


# ─── Admin Create User ────────────────────────────────────────────────

@router.post("/users", response_model=AdminCreateUserResponse, status_code=status.HTTP_201_CREATED)
async def admin_create_user(
    request: Request,
    body: AdminCreateUserRequest,
    background_tasks: BackgroundTasks,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Create a new user with temporary password (super_admin only)."""
    # Check email uniqueness
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if db.query(User).filter(User.username == body.username).first():
        raise HTTPException(status_code=400, detail="Username already taken")

    temp_password = secrets.token_urlsafe(12)
    new_user = User(
        email=body.email,
        username=body.username,
        password_hash=hash_password(temp_password),
        full_name=body.full_name,
        phone=body.phone,
        company=body.company,
        job_title=body.job_title,
        role=body.role,
        subscription_tier=body.subscription_tier,
        is_active=True,
        is_verified=True,
        must_change_password=True,
        created_by=admin.id,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Initialize credits (tier-aware)
    try:
        initialize_user_credits(db, new_user.id, amount=body.initial_credits, tier=body.subscription_tier)
    except Exception:
        pass

    # Add to org if specified
    org_name = None
    if body.org_id:
        try:
            member = add_member(db, str(body.org_id), str(new_user.id), body.org_role)
            org = db.query(Organization).filter(Organization.id == body.org_id).first()
            if org:
                org_name = org.name
        except HTTPException:
            pass  # org full or not found, user still created

    # Send email
    if body.send_email:
        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None
        background_tasks.add_task(send_admin_created_account_email, new_user.email, new_user.username, temp_password, org_name, frontend_url)

    log_activity(db, admin.id, "admin_create_user", "user", new_user.id, {"email": body.email, "role": body.role})

    return AdminCreateUserResponse(
        id=new_user.id,
        email=new_user.email,
        username=new_user.username,
        temp_password=temp_password,
        must_change_password=True,
        message="User created successfully",
    )


# ─── Admin Edit User ──────────────────────────────────────────────────

@router.patch("/users/{user_id}")
def admin_edit_user(
    user_id: str,
    body: AdminEditUserRequest,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Edit user details (super_admin only)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    changes = body.model_dump(exclude_unset=True)

    # Validate uniqueness if email/username changed
    if "email" in changes and changes["email"] != user.email:
        if db.query(User).filter(User.email == changes["email"]).first():
            raise HTTPException(status_code=400, detail="Email already in use")
    if "username" in changes and changes["username"] != user.username:
        if db.query(User).filter(User.username == changes["username"]).first():
            raise HTTPException(status_code=400, detail="Username already taken")

    for k, v in changes.items():
        setattr(user, k, v)

    db.commit()
    log_activity(db, admin.id, "admin_edit_user", "user", user.id, changes)
    return {"message": "User updated successfully"}


# ─── Admin Reset User Password ────────────────────────────────────────

@router.post("/users/{user_id}/reset-password", response_model=AdminResetPasswordResponse)
async def admin_reset_password(
    user_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    body: AdminResetPasswordRequest = AdminResetPasswordRequest(),
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Force reset a user's password (super_admin only)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    temp_password = secrets.token_urlsafe(12)
    user.password_hash = hash_password(temp_password)
    user.must_change_password = True
    db.commit()

    # Revoke all refresh tokens
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked == False,
    ).update({"revoked": True})
    db.commit()

    if body.send_email:
        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None
        background_tasks.add_task(send_admin_created_account_email, user.email, user.username, temp_password, None, frontend_url)

    log_activity(db, admin.id, "admin_reset_password", "user", user.id)

    return AdminResetPasswordResponse(
        temp_password=temp_password,
        message="Password reset successfully",
    )


# ─── Admin Unlock Account ─────────────────────────────────────────────

@router.post("/users/{user_id}/unlock")
def admin_unlock_user(
    user_id: str,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Unlock a locked user account (super_admin only)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()

    log_activity(db, admin.id, "admin_unlock_user", "user", user.id)
    return {"message": "Account unlocked successfully"}


# ─── Admin Delete User ───────────────────────────────────────────────

@router.delete("/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Hard-delete a user and all related data (super_admin only).
    Cannot delete super_admin users or self.

    Cascade-deleted by FK: UserCredit, CreditTransaction, CADSession
    (→ SessionHistory), OrganizationMember.
    ActivityLog.user_id is SET NULL (log preserved).
    RefreshToken has no FK — deleted manually.
    """
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if str(user.id) == str(admin.id):
        raise HTTPException(status_code=400, detail="Cannot delete yourself")

    if getattr(user, 'role', 'member') == 'super_admin':
        raise HTTPException(status_code=400, detail="Cannot delete super_admin users")

    email = user.email  # capture before deletion for the log

    # Delete refresh tokens (no FK cascade)
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id).delete()

    # Hard-delete the user row — FK cascades handle the rest
    db.delete(user)
    db.commit()

    log_activity(db, admin.id, "admin_delete_user", "user", None, {"email": email, "deleted_user_id": user_id})
    return {"message": "User deleted successfully"}


# ─── Admin View User Credit History ──────────────────────────────────

@router.get("/users/{user_id}/credit-history")
def admin_get_user_credit_history(
    user_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get credit transaction history for a specific user."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    q = db.query(CreditTransaction).filter(CreditTransaction.user_id == user_id)
    q = q.order_by(CreditTransaction.created_at.desc())
    transactions = q.offset((page - 1) * page_size).limit(page_size).all()

    return [
        {
            "id": str(t.id),
            "amount": t.amount,
            "transaction_type": t.transaction_type,
            "description": t.description,
            "session_id": t.session_id,
            "org_id": str(t.org_id) if t.org_id else None,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        }
        for t in transactions
    ]
