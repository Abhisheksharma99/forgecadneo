"""
Admin panel API endpoints
"""
from __future__ import annotations
import os
import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, BackgroundTasks, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.database import get_db
from app.core.config import settings
from app.core.security import get_current_admin_user, get_super_admin_user, hash_password
from app.models.user import User, RefreshToken
from app.models.organization import Organization, OrganizationMember
from app.models.credit import UserCredit, CreditTransaction
from app.models.activity import ActivityLog
from app.models.session import CADSession
from app.models.error_log import ErrorLog
from app.models.payment import PaymentOrder, PaymentWebhook, Subscription
from app.services.credit_service import grant_credits, get_credit_balance, initialize_user_credits, provision_tier_credits
from app.schemas.credit import GrantCreditsRequest
from app.services.activity_service import log_activity
from app.services.email_service import send_admin_created_account_email
from app.services.org_service import add_member
from app.services import payment_service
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
    AdminSessionSummary,
    AdminSessionDetail,
    AdminErrorLogResponse,
    AdminErrorStatsResponse,
    AdminPaymentOrderResponse,
    AdminPaymentOverviewResponse,
    AdminPaymentWebhookResponse,
    AdminSubscriptionResponse,
    AdminCreateTestPaymentRequest,
    ResolveErrorRequest,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _format_amount_paise(amount_paise: int | None, currency: str = "INR") -> str:
    amount_paise = amount_paise or 0
    return f"{currency} {amount_paise / 100:,.2f}"


def _gateway_configured() -> bool:
    if settings.CASHFREE_ENV == "PRODUCTION":
        return bool(settings.CASHFREE_PROD_APP_ID or settings.CASHFREE_APP_ID) and bool(
            settings.CASHFREE_PROD_SECRET_KEY or settings.CASHFREE_SECRET_KEY
        )
    return bool(settings.CASHFREE_TEST_APP_ID or settings.CASHFREE_APP_ID) and bool(
        settings.CASHFREE_TEST_SECRET_KEY or settings.CASHFREE_SECRET_KEY
    )


def _admin_payment_probe_enabled() -> bool:
    if settings.CASHFREE_ENV == "PRODUCTION":
        return settings.ALLOW_ADMIN_PAYMENT_PROBE_IN_PRODUCTION
    return True


def _get_payment_test_user(
    db: Session,
    admin: User,
    user_id: str | None = None,
    email: str | None = None,
) -> User:
    if user_id:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Target user not found")
        return user

    if email:
        user = db.query(User).filter(User.email == email).first()
        if not user:
            raise HTTPException(status_code=404, detail="Target user not found")
        return user

    return admin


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
    total_sessions = db.query(sqlfunc.count(CADSession.id)).scalar() or 0
    unresolved_errors = db.query(sqlfunc.count(ErrorLog.id)).filter(ErrorLog.resolved == 0).scalar() or 0

    return AdminStatsResponse(
        total_users=total_users,
        verified_users=verified_users,
        active_users=active_users,
        total_credits_granted=total_granted,
        total_credits_used=total_used,
        tier_breakdown=tier_breakdown,
        total_organizations=total_orgs,
        total_sessions=total_sessions,
        unresolved_errors=unresolved_errors,
    )


@router.get("/payments/overview", response_model=AdminPaymentOverviewResponse)
def admin_get_payment_overview(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Aggregate payment metrics for the admin dashboard."""
    total_orders = db.query(sqlfunc.count(PaymentOrder.id)).scalar() or 0
    created_orders = db.query(sqlfunc.count(PaymentOrder.id)).filter(PaymentOrder.status == "CREATED").scalar() or 0
    paid_orders = db.query(sqlfunc.count(PaymentOrder.id)).filter(PaymentOrder.status == "PAID").scalar() or 0
    failed_orders = db.query(sqlfunc.count(PaymentOrder.id)).filter(
        PaymentOrder.status.in_(["FAILED", "FAILURE", "CANCELLED", "VOID", "EXPIRED"])
    ).scalar() or 0
    pending_orders = max(total_orders - paid_orders - failed_orders, 0)
    total_paid_amount_paise = (
        db.query(sqlfunc.coalesce(sqlfunc.sum(PaymentOrder.amount_paise), 0))
        .filter(PaymentOrder.status == "PAID")
        .scalar()
    ) or 0
    active_subscriptions = db.query(sqlfunc.count(Subscription.id)).filter(Subscription.status == "active").scalar() or 0
    cancelled_subscriptions = db.query(sqlfunc.count(Subscription.id)).filter(Subscription.status == "cancelled").scalar() or 0
    total_webhooks = db.query(sqlfunc.count(PaymentWebhook.id)).scalar() or 0
    processed_webhooks = db.query(sqlfunc.count(PaymentWebhook.id)).filter(PaymentWebhook.processed == True).scalar() or 0
    failed_webhooks = max(total_webhooks - processed_webhooks, 0)

    return AdminPaymentOverviewResponse(
        total_orders=total_orders,
        created_orders=created_orders,
        paid_orders=paid_orders,
        failed_orders=failed_orders,
        pending_orders=pending_orders,
        total_paid_amount_paise=total_paid_amount_paise,
        total_paid_amount_display=_format_amount_paise(total_paid_amount_paise),
        active_subscriptions=active_subscriptions,
        cancelled_subscriptions=cancelled_subscriptions,
        total_webhooks=total_webhooks,
        processed_webhooks=processed_webhooks,
        failed_webhooks=failed_webhooks,
        cashfree_env=settings.CASHFREE_ENV,
        gateway_configured=_gateway_configured(),
        admin_payment_probe_enabled=_admin_payment_probe_enabled(),
        admin_payment_probe_amount_paise=settings.ADMIN_PAYMENT_PROBE_AMOUNT_PAISE,
    )


@router.get("/payments/orders", response_model=list[AdminPaymentOrderResponse])
def admin_list_payment_orders(
    search: str = Query(None),
    user_id: str = Query(None),
    status: str = Query(None),
    plan_type: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List payment orders with user info for the admin dashboard."""
    q = db.query(PaymentOrder, User.email, User.username).join(User, PaymentOrder.user_id == User.id)

    if user_id:
        q = q.filter(PaymentOrder.user_id == user_id)
    if status:
        q = q.filter(PaymentOrder.status == status.upper())
    if plan_type:
        q = q.filter(PaymentOrder.plan_type == plan_type)
    if search:
        like = f"%{search}%"
        q = q.filter(
            (PaymentOrder.order_id.ilike(like))
            | (PaymentOrder.cashfree_order_id.ilike(like))
            | (User.email.ilike(like))
            | (User.username.ilike(like))
            | (PaymentOrder.cf_payment_id.ilike(like))
        )

    rows = q.order_by(PaymentOrder.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return [
        AdminPaymentOrderResponse(
            id=order.id,
            order_id=order.order_id,
            cashfree_order_id=order.cashfree_order_id,
            payment_session_id=order.payment_session_id,
            user_id=order.user_id,
            user_email=email,
            username=username,
            subscription_id=order.subscription_id,
            amount_paise=order.amount_paise,
            amount_display=_format_amount_paise(order.amount_paise, order.currency),
            currency=order.currency,
            status=order.status,
            plan_type=order.plan_type,
            cf_payment_id=order.cf_payment_id,
            payment_method=order.payment_method,
            failure_reason=order.failure_reason,
            created_at=order.created_at,
            updated_at=order.updated_at,
        )
        for order, email, username in rows
    ]


@router.get("/payments/orders/{order_id}", response_model=AdminPaymentOrderResponse)
def admin_get_payment_order(
    order_id: str,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get a single payment order by its public order id."""
    row = (
        db.query(PaymentOrder, User.email, User.username)
        .join(User, PaymentOrder.user_id == User.id)
        .filter(PaymentOrder.order_id == order_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Payment order not found")

    order, email, username = row
    return AdminPaymentOrderResponse(
        id=order.id,
        order_id=order.order_id,
        cashfree_order_id=order.cashfree_order_id,
        payment_session_id=order.payment_session_id,
        user_id=order.user_id,
        user_email=email,
        username=username,
        subscription_id=order.subscription_id,
        amount_paise=order.amount_paise,
        amount_display=_format_amount_paise(order.amount_paise, order.currency),
        currency=order.currency,
        status=order.status,
        plan_type=order.plan_type,
        cf_payment_id=order.cf_payment_id,
        payment_method=order.payment_method,
        failure_reason=order.failure_reason,
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


@router.get("/payments/subscriptions", response_model=list[AdminSubscriptionResponse])
def admin_list_subscriptions(
    search: str = Query(None),
    status: str = Query(None),
    plan_type: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List subscriptions with user info for the admin dashboard."""
    q = db.query(Subscription, User.email, User.username).join(User, Subscription.user_id == User.id)

    if status:
        q = q.filter(Subscription.status == status)
    if plan_type:
        q = q.filter(Subscription.plan_type == plan_type)
    if search:
        like = f"%{search}%"
        q = q.filter(
            (User.email.ilike(like))
            | (User.username.ilike(like))
            | (Subscription.plan_type.ilike(like))
            | (Subscription.cashfree_subscription_id.ilike(like))
        )

    rows = q.order_by(Subscription.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return [
        AdminSubscriptionResponse(
            id=subscription.id,
            user_id=subscription.user_id,
            user_email=email,
            username=username,
            plan_type=subscription.plan_type,
            status=subscription.status,
            amount_paise=subscription.amount_paise,
            amount_display=_format_amount_paise(subscription.amount_paise, subscription.currency),
            currency=subscription.currency,
            current_period_start=subscription.current_period_start,
            current_period_end=subscription.current_period_end,
            cancelled_at=subscription.cancelled_at,
            cancel_reason=subscription.cancel_reason,
            created_at=subscription.created_at,
            updated_at=subscription.updated_at,
        )
        for subscription, email, username in rows
    ]


@router.get("/payments/webhooks", response_model=list[AdminPaymentWebhookResponse])
def admin_list_payment_webhooks(
    event_type: str = Query(None),
    processed: bool | None = Query(None),
    order_id: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List recent payment webhooks for debugging gateway issues."""
    q = db.query(PaymentWebhook)

    if event_type:
        q = q.filter(PaymentWebhook.event_type == event_type)
    if processed is not None:
        q = q.filter(PaymentWebhook.processed == processed)
    if order_id:
        q = q.filter(PaymentWebhook.order_id == order_id)

    webhooks = q.order_by(PaymentWebhook.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return [
        AdminPaymentWebhookResponse(
            id=webhook.id,
            event_type=webhook.event_type,
            order_id=webhook.order_id,
            cf_payment_id=webhook.cf_payment_id,
            processed=webhook.processed,
            error_message=webhook.error_message,
            payload=webhook.payload,
            created_at=webhook.created_at,
        )
        for webhook in webhooks
    ]


@router.post("/payments/test-order")
async def admin_create_test_payment_order(
    body: AdminCreateTestPaymentRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Create an admin payment probe order using the active Cashfree environment."""
    if not _gateway_configured():
        raise HTTPException(status_code=400, detail="Cashfree credentials are not configured for the active environment")
    if not _admin_payment_probe_enabled():
        raise HTTPException(
            status_code=403,
            detail="Admin payment probe is disabled in production",
        )

    target_user = _get_payment_test_user(
        db,
        admin,
        user_id=str(body.user_id) if body.user_id else None,
        email=body.email,
    )
    result = await payment_service.create_payment_order(
        db,
        target_user,
        body.plan_type,
        amount_paise_override=settings.ADMIN_PAYMENT_PROBE_AMOUNT_PAISE,
    )

    log_activity(
        db,
        admin.id,
        "admin_create_payment_probe_order",
        "payment_order",
        result["order_id"],
        {
            "target_user_id": str(target_user.id),
            "target_email": target_user.email,
            "plan_type": body.plan_type,
            "cashfree_env": settings.CASHFREE_ENV,
            "amount_paise": settings.ADMIN_PAYMENT_PROBE_AMOUNT_PAISE,
        },
    )

    return {
        "message": "Payment probe order created",
        "cashfree_env": settings.CASHFREE_ENV,
        "user_id": str(target_user.id),
        "email": target_user.email,
        **result,
    }


@router.post("/payments/orders/{order_id}/verify")
async def admin_verify_payment_order(
    order_id: str,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Verify and activate a payment order from the admin dashboard."""
    payment_order = db.query(PaymentOrder).filter(PaymentOrder.order_id == order_id).first()
    if not payment_order:
        raise HTTPException(status_code=404, detail="Payment order not found")

    result = await payment_service.verify_payment(db, order_id, payment_order.user_id)

    log_activity(
        db,
        admin.id,
        "admin_verify_payment_order",
        "payment_order",
        order_id,
        {
            "target_user_id": str(payment_order.user_id),
            "status": result["status"],
            "plan_type": result["plan_type"],
        },
    )

    return result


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


# ─── Admin Session Browser ───────────────────────────────────────────

@router.get("/sessions", response_model=list[AdminSessionSummary])
def admin_list_sessions(
    user_id: str = Query(None),
    search: str = Query(None),
    workflow_mode: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List all CAD sessions with user info. Supports search, filters, pagination."""
    q = db.query(CADSession, User.username, User.email).outerjoin(
        User, CADSession.user_id == User.id
    )

    if user_id:
        q = q.filter(CADSession.user_id == user_id)

    if workflow_mode:
        q = q.filter(CADSession.workflow_mode == workflow_mode)

    if search:
        like = f"%{search}%"
        q = q.filter(
            (User.username.ilike(like))
            | (User.email.ilike(like))
            | (CADSession.description.ilike(like))
            | (CADSession.name.ilike(like))
        )

    q = q.order_by(CADSession.created_at.desc())
    total = q.count()
    rows = q.offset((page - 1) * page_size).limit(page_size).all()

    # Batch-resolve the AI model for every session on this page in one query.
    # The model lives on the generation event, not the session; keep the
    # earliest 'generate' event per session (the one that produced it).
    from app.models.generation_event import GenerationEvent
    session_ids = [str(session.id) for session, _u, _e in rows]
    model_by_session: dict[str, str] = {}
    if session_ids:
        events = (
            db.query(GenerationEvent)
            .filter(
                GenerationEvent.session_id.in_(session_ids),
                GenerationEvent.event_type == "generate",
            )
            .order_by(GenerationEvent.created_at.asc())
            .all()
        )
        for ev in events:
            model = ev.model_served or ev.model_requested
            if model:
                model_by_session.setdefault(ev.session_id, model)

    result = []
    for session, username, email in rows:
        result.append(AdminSessionSummary(
            id=session.id,
            user_id=session.user_id,
            username=username,
            user_email=email,
            name=getattr(session, 'name', None),
            description=session.description,
            workflow_mode=getattr(session, 'workflow_mode', None),
            model_used=model_by_session.get(str(session.id)),
            has_drawing=bool(session.drawing_path),
            code_length=len(session.scad_code or ""),
            chat_message_count=len(session.chat_history or []),
            created_at=session.created_at,
            updated_at=getattr(session, 'updated_at', None),
        ))

    return result


@router.get("/sessions/{session_id}", response_model=AdminSessionDetail)
def admin_get_session_detail(
    session_id: str,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get full session detail including code, parameters, chat history."""
    row = db.query(CADSession, User.username, User.email).outerjoin(
        User, CADSession.user_id == User.id
    ).filter(CADSession.id == session_id).first()

    if not row:
        raise HTTPException(status_code=404, detail="Session not found")

    session, username, email = row

    # Which AI model produced this session — recorded on the generation event,
    # not the session itself. Use the first 'generate' event for this session.
    from app.models.generation_event import GenerationEvent
    gen_event = (
        db.query(GenerationEvent)
        .filter(
            GenerationEvent.session_id == str(session.id),
            GenerationEvent.event_type == "generate",
        )
        .order_by(GenerationEvent.created_at.asc())
        .first()
    )
    model_used = None
    if gen_event:
        model_used = gen_event.model_served or gen_event.model_requested

    return AdminSessionDetail(
        id=session.id,
        user_id=session.user_id,
        username=username,
        user_email=email,
        scad_code=session.scad_code,
        parameters=session.parameters,
        chat_history=session.chat_history,
        name=getattr(session, 'name', None),
        description=session.description,
        drawing_path=session.drawing_path,
        workflow_mode=getattr(session, 'workflow_mode', None),
        workflow_step=getattr(session, 'workflow_step', None),
        model_used=model_used,
        created_at=session.created_at,
        updated_at=getattr(session, 'updated_at', None),
    )


@router.get("/sessions/{session_id}/drawing")
def admin_get_session_drawing(
    session_id: str,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Serve the uploaded drawing image for a session (admin access)."""
    session = db.query(CADSession).filter(CADSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    drawing_path = session.drawing_path
    if not drawing_path or not os.path.exists(drawing_path):
        raise HTTPException(status_code=404, detail="Drawing file not found")

    # Determine media type from extension
    ext = os.path.splitext(drawing_path)[1].lower()
    media_types = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf"}
    media_type = media_types.get(ext, "application/octet-stream")

    return FileResponse(drawing_path, media_type=media_type)


# ─── Admin Error Logs ────────────────────────────────────────────────

@router.get("/error-logs", response_model=list[AdminErrorLogResponse])
def admin_list_error_logs(
    severity: str = Query(None),
    error_type: str = Query(None),
    source: str = Query(None),
    resolved: int = Query(None),
    start_date: str = Query(None),
    end_date: str = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """List error logs with filters and pagination."""
    q = db.query(ErrorLog, User.username).outerjoin(
        User, ErrorLog.user_id == User.id
    )

    if severity:
        q = q.filter(ErrorLog.severity == severity)
    if error_type:
        q = q.filter(ErrorLog.error_type == error_type)
    if source:
        q = q.filter(ErrorLog.source == source)
    if resolved is not None:
        q = q.filter(ErrorLog.resolved == resolved)
    if start_date:
        try:
            sd = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
            q = q.filter(ErrorLog.created_at >= sd)
        except ValueError:
            pass
    if end_date:
        try:
            ed = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
            q = q.filter(ErrorLog.created_at <= ed)
        except ValueError:
            pass

    q = q.order_by(ErrorLog.created_at.desc())
    rows = q.offset((page - 1) * page_size).limit(page_size).all()

    result = []
    for error, username in rows:
        result.append(AdminErrorLogResponse(
            id=error.id,
            user_id=error.user_id,
            username=username,
            severity=error.severity,
            error_type=error.error_type,
            source=error.source,
            message=error.message,
            traceback=error.traceback,
            request_path=error.request_path,
            request_method=error.request_method,
            session_id=error.session_id,
            model_used=error.model_used,
            details=error.details,
            resolved=error.resolved or 0,
            resolved_at=error.resolved_at,
            created_at=error.created_at,
        ))

    return result


@router.patch("/error-logs/{error_id}")
def admin_resolve_error_log(
    error_id: str,
    body: ResolveErrorRequest,
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Mark an error log as resolved or ignored."""
    error = db.query(ErrorLog).filter(ErrorLog.id == error_id).first()
    if not error:
        raise HTTPException(status_code=404, detail="Error log not found")

    error.resolved = body.resolved
    if body.resolved > 0:
        error.resolved_at = datetime.now(timezone.utc)
        error.resolved_by = admin.id
    else:
        error.resolved_at = None
        error.resolved_by = None

    db.commit()
    status_label = {0: "open", 1: "resolved", 2: "ignored"}.get(body.resolved, "unknown")
    return {"message": f"Error marked as {status_label}"}


@router.get("/error-stats", response_model=AdminErrorStatsResponse)
def admin_get_error_stats(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get error statistics for the dashboard."""
    from datetime import timedelta

    now = datetime.now(timezone.utc)
    total_all = db.query(sqlfunc.count(ErrorLog.id)).scalar() or 0
    total_24h = db.query(sqlfunc.count(ErrorLog.id)).filter(
        ErrorLog.created_at >= now - timedelta(hours=24)
    ).scalar() or 0
    total_7d = db.query(sqlfunc.count(ErrorLog.id)).filter(
        ErrorLog.created_at >= now - timedelta(days=7)
    ).scalar() or 0
    unresolved = db.query(sqlfunc.count(ErrorLog.id)).filter(ErrorLog.resolved == 0).scalar() or 0

    severity_rows = db.query(ErrorLog.severity, sqlfunc.count(ErrorLog.id)).group_by(ErrorLog.severity).all()
    by_severity = {sev: count for sev, count in severity_rows}

    type_rows = db.query(ErrorLog.error_type, sqlfunc.count(ErrorLog.id)).group_by(ErrorLog.error_type).all()
    by_error_type = {et: count for et, count in type_rows}

    return AdminErrorStatsResponse(
        total_errors_24h=total_24h,
        total_errors_7d=total_7d,
        total_errors_all=total_all,
        unresolved_count=unresolved,
        by_severity=by_severity,
        by_error_type=by_error_type,
    )
