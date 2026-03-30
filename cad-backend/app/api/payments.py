"""
Payment endpoints — plan listing, order creation, verification,
webhook handling, subscription management, and payment history.
"""
from __future__ import annotations

import json
import logging
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_verified_user
from app.middleware.rate_limit import limiter
from app.models.user import User
from app.schemas.payment import (
    CancelSubscriptionRequest,
    CreateOrderRequest,
    CreateOrderResponse,
    PaymentHistoryResponse,
    PaymentVerifyRequest,
    PaymentVerifyResponse,
    PlanInfo,
    PlansResponse,
    SubscriptionResponse,
)
from app.services import payment_service
from app.services.payment_service import PLAN_PRICING
from app.services.activity_service import log_activity

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/payments", tags=["payments"])

# ---------------------------------------------------------------------------
# Feature lists shown on the pricing page (kept alongside the route for
# easy editing; could later move to tier_config if needed).
# ---------------------------------------------------------------------------
_PLAN_FEATURES: dict[str, list[str]] = {
    "pro": [
        "50 generation credits per month",
        "5 free refinements per session",
        "Priority model queue",
        "STL + STEP export",
        "Email support",
    ],
    "enterprise": [
        "200 generation credits per month",
        "Unlimited refinements",
        "Dedicated model queue",
        "All export formats",
        "Priority email + chat support",
        "Organization management",
        "API access",
    ],
}


# ---------------------------------------------------------------------------
# 1. GET /api/payments/plans  (public)
# ---------------------------------------------------------------------------
@router.get("/plans", response_model=PlansResponse)
def list_plans():
    """Return available subscription plans with pricing details."""
    plans: list[PlanInfo] = []
    for plan_type, plan in PLAN_PRICING.items():
        amount_rupees = plan["amount_paise"] / 100
        plans.append(
            PlanInfo(
                name=plan["label"],
                plan_type=plan_type,
                price_monthly_inr=plan["amount_paise"],
                price_display=f"INR {amount_rupees:,.0f}/mo",
                credits=plan["credits"],
                free_refinements=plan["free_refinements"],
                features=_PLAN_FEATURES.get(plan_type, []),
                highlighted=plan_type == "pro",
            )
        )
    return PlansResponse(plans=plans)


# ---------------------------------------------------------------------------
# 2. POST /api/payments/create-order  (verified user, rate limited)
# ---------------------------------------------------------------------------
@router.post("/create-order", response_model=CreateOrderResponse)
@limiter.limit("5/minute")
async def create_order(
    request: Request,
    body: CreateOrderRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Create a Cashfree payment order for the selected plan."""
    result = await payment_service.create_payment_order(db, current_user, body.plan_type)

    log_activity(
        db,
        current_user.id,
        "create_payment_order",
        "payment_order",
        result["order_id"],
        {"plan_type": body.plan_type, "amount": result["amount"]},
    )

    return CreateOrderResponse(
        order_id=result["order_id"],
        payment_session_id=result["payment_session_id"],
        order_amount=result["amount"],
        order_currency=result["currency"],
        plan_type=result["plan_type"],
    )


# ---------------------------------------------------------------------------
# 3. POST /api/payments/verify  (verified user)
# ---------------------------------------------------------------------------
@router.post("/verify", response_model=PaymentVerifyResponse)
async def verify_payment(
    body: PaymentVerifyRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Verify a completed payment and activate the subscription."""
    result = await payment_service.verify_payment(db, body.order_id, current_user.id)

    log_activity(
        db,
        current_user.id,
        "verify_payment",
        "payment_order",
        body.order_id,
        {"status": result["status"], "plan_type": result["plan_type"]},
    )

    return PaymentVerifyResponse(
        status=result["status"],
        plan_type=result["plan_type"],
        message=result["message"],
    )


# ---------------------------------------------------------------------------
# 4. POST /api/payments/webhook  (NO auth -- called by Cashfree)
# ---------------------------------------------------------------------------
@router.post("/webhook")
async def payment_webhook(
    request: Request,
    x_webhook_signature: str = Header("", alias="x-webhook-signature"),
    db: Session = Depends(get_db),
):
    """
    Receive and process Cashfree payment webhooks.

    Accepts the raw request body so that the HMAC-SHA256 signature
    verification in the service layer operates on the exact bytes
    that Cashfree signed.
    """
    try:
        raw_body = await request.body()
        payload = json.loads(raw_body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        logger.warning("Webhook received non-JSON body")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON payload.",
        )

    success = await payment_service.handle_webhook(db, payload, x_webhook_signature)

    if not success:
        # Return 200 anyway to prevent Cashfree from retrying on
        # signature failures or non-actionable events — the webhook
        # record is already persisted for investigation.
        logger.warning("Webhook processing returned failure; acknowledging to gateway")

    return {"status": "ok"}


# ---------------------------------------------------------------------------
# 5. GET /api/payments/subscription  (verified user)
# ---------------------------------------------------------------------------
@router.get("/subscription", response_model=SubscriptionResponse)
def get_subscription(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Return the current user's active subscription, or 404."""
    subscription = payment_service.get_active_subscription(db, current_user.id)
    if not subscription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active subscription found.",
        )

    amount_display = f"INR {subscription.amount_paise / 100:,.2f}" if subscription.amount_paise else "N/A"

    return SubscriptionResponse(
        id=str(subscription.id),
        plan_type=subscription.plan_type,
        status=subscription.status,
        amount_display=amount_display,
        current_period_start=subscription.current_period_start,
        current_period_end=subscription.current_period_end,
        cancelled_at=subscription.cancelled_at,
        cancel_reason=subscription.cancel_reason,
        created_at=subscription.created_at,
    )


# ---------------------------------------------------------------------------
# 6. POST /api/payments/cancel  (verified user)
# ---------------------------------------------------------------------------
@router.post("/cancel", response_model=SubscriptionResponse)
def cancel_subscription(
    body: CancelSubscriptionRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Cancel the current user's active subscription."""
    subscription = payment_service.cancel_subscription(db, current_user.id, body.reason)

    log_activity(
        db,
        current_user.id,
        "cancel_subscription",
        "subscription",
        str(subscription.id),
        {"plan_type": subscription.plan_type, "reason": body.reason},
    )

    amount_display = f"INR {subscription.amount_paise / 100:,.2f}" if subscription.amount_paise else "N/A"

    return SubscriptionResponse(
        id=str(subscription.id),
        plan_type=subscription.plan_type,
        status=subscription.status,
        amount_display=amount_display,
        current_period_start=subscription.current_period_start,
        current_period_end=subscription.current_period_end,
        cancelled_at=subscription.cancelled_at,
        cancel_reason=subscription.cancel_reason,
        created_at=subscription.created_at,
    )


# ---------------------------------------------------------------------------
# 7. GET /api/payments/history  (verified user)
# ---------------------------------------------------------------------------
@router.get("/history", response_model=list[PaymentHistoryResponse])
def payment_history(
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Return the current user's payment history, newest first."""
    orders = payment_service.get_payment_history(db, current_user.id, limit)

    return [
        PaymentHistoryResponse(
            id=str(o.get("order_id", "")),
            order_id=o["order_id"],
            amount_display=o["amount_display"],
            status=o["status"],
            plan_type=o["plan_type"],
            payment_method=o.get("payment_method"),
            created_at=o["created_at"],
        )
        for o in orders
    ]
