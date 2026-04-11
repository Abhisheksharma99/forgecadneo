"""
Payment service — Cashfree payment gateway integration.

Handles order creation, payment verification, webhook processing,
subscription lifecycle, and credit provisioning on successful payment.
"""
import httpx
import json
import uuid
import logging
import hmac
import hashlib
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from sqlalchemy.orm import Session
from sqlalchemy import text

from fastapi import HTTPException, status

from app.core.config import settings
from app.models.payment import Subscription, PaymentOrder, PaymentWebhook
from app.models.user import User
from app.models.credit import UserCredit, CreditTransaction
from app.core.tier_config import get_tier_config
from app.services.email_service import send_admin_payment_received_email

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Plan pricing (amounts in paise — INR smallest unit)
# ---------------------------------------------------------------------------
PLAN_PRICING = {
    "pro": {
        "amount_paise": 399900,
        "label": "Pro",
        "credits": 50,
        "free_refinements": 5,
    },
    "enterprise": {
        "amount_paise": 1199900,
        "label": "Enterprise",
        "credits": 200,
        "free_refinements": -1,  # unlimited
    },
}

# ---------------------------------------------------------------------------
# Cashfree helpers
# ---------------------------------------------------------------------------

def _get_cashfree_credentials() -> tuple[str, str]:
    """Resolve Cashfree credentials for the active environment with fallback."""
    env = getattr(settings, "CASHFREE_ENV", "TEST")
    if env == "PRODUCTION":
        app_id = settings.CASHFREE_PROD_APP_ID or settings.CASHFREE_APP_ID
        secret = settings.CASHFREE_PROD_SECRET_KEY or settings.CASHFREE_SECRET_KEY
        return app_id, secret

    app_id = settings.CASHFREE_TEST_APP_ID or settings.CASHFREE_APP_ID
    secret = settings.CASHFREE_TEST_SECRET_KEY or settings.CASHFREE_SECRET_KEY
    return app_id, secret

def _get_cashfree_base_url() -> str:
    """Return the Cashfree API base URL based on configured environment."""
    if getattr(settings, "CASHFREE_ENV", "TEST") == "PRODUCTION":
        return "https://api.cashfree.com/pg"
    return "https://sandbox.cashfree.com/pg"


def _cashfree_headers() -> dict:
    """Standard headers for every Cashfree API call."""
    app_id, secret = _get_cashfree_credentials()
    return {
        "x-client-id": app_id,
        "x-client-secret": secret,
        "x-api-version": "2023-08-01",
        "Content-Type": "application/json",
    }


def _normalize_base_url(url: str | None) -> str:
    """Normalize configured app/backend URLs by trimming trailing slashes."""
    return (url or "").strip().rstrip("/")


def _derive_frontend_base_url() -> str:
    """
    Resolve the public frontend origin used in Cashfree redirects.

    In production Cashfree requires HTTPS. If FRONTEND_URL is still a local
    HTTP URL, derive a safe HTTPS origin from BACKEND_URL instead.
    """
    frontend = _normalize_base_url(settings.FRONTEND_URL)
    env = getattr(settings, "CASHFREE_ENV", "TEST")

    if env != "PRODUCTION":
        return frontend

    if frontend.startswith("https://"):
        return frontend

    backend_url = _normalize_base_url(getattr(settings, "BACKEND_URL", ""))
    if backend_url.startswith("https://"):
        parsed = urlparse(backend_url)
        return f"{parsed.scheme}://{parsed.netloc}"

    logger.warning(
        "FRONTEND_URL is not HTTPS in PRODUCTION mode; using configured value as-is: %s",
        frontend,
    )
    return frontend


def _get_return_url(order_id: str) -> str:
    """Return the public Cashfree redirect target."""
    frontend_base = _derive_frontend_base_url()
    return f"{frontend_base}/pricing?order_id={order_id}&status=success"


def _get_webhook_url() -> str:
    """
    Derive the backend webhook URL.

    Uses BACKEND_URL setting if available, otherwise falls back to
    FRONTEND_URL with the port swapped to 8000 (dev convenience).
    """
    backend_url = _normalize_base_url(getattr(settings, "BACKEND_URL", None))
    if backend_url:
        if backend_url.endswith("/api"):
            return f"{backend_url}/payments/webhook"
        return f"{backend_url}/api/payments/webhook"

    # Dev fallback: swap frontend port to backend port
    frontend = _normalize_base_url(settings.FRONTEND_URL)
    if "localhost:5173" in frontend:
        return frontend.replace("localhost:5173", "localhost:8000") + "/api/payments/webhook"
    if "localhost:3000" in frontend:
        return frontend.replace("localhost:3000", "localhost:8000") + "/api/payments/webhook"

    # Production: assume same domain, different path
    return frontend.rstrip("/").replace("://", "://api.") + "/api/payments/webhook"


# ---------------------------------------------------------------------------
# 1. Create payment order
# ---------------------------------------------------------------------------

async def create_payment_order(
    db: Session,
    user: User,
    plan_type: str,
    amount_paise_override: int | None = None,
) -> dict:
    """
    Create a Cashfree order for the given plan and persist a PaymentOrder row.

    Returns a dict with order_id, payment_session_id, amount, currency, plan_type
    that the frontend uses to open the Cashfree checkout widget.
    """
    # Validate plan
    if plan_type not in PLAN_PRICING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid plan type '{plan_type}'. Must be one of: {', '.join(PLAN_PRICING.keys())}",
        )

    plan = PLAN_PRICING[plan_type]
    order_id = f"fcn_{uuid.uuid4().hex[:16]}"
    amount_paise = amount_paise_override if amount_paise_override is not None else plan["amount_paise"]
    amount_rupees = round(amount_paise / 100, 2)

    # Build Cashfree order payload
    cashfree_payload = {
        "order_id": order_id,
        "order_amount": amount_rupees,
        "order_currency": "INR",
        "customer_details": {
            "customer_id": str(user.id),
            "customer_email": user.email,
            "customer_phone": getattr(user, "phone", None) or "9999999999",
            "customer_name": user.full_name or user.username,
        },
        "order_meta": {
            "return_url": _get_return_url(order_id),
            "notify_url": _get_webhook_url(),
        },
        "order_note": f"ForgeCadNeo {plan['label']} Plan Subscription",
    }

    # Call Cashfree create order API
    base_url = _get_cashfree_base_url()
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/orders",
                headers=_cashfree_headers(),
                json=cashfree_payload,
            )

        if resp.status_code not in (200, 201):
            error_body = resp.text
            logger.error(
                "Cashfree create order failed: status=%s body=%s",
                resp.status_code,
                error_body,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Payment gateway error. Please try again later.",
            )

        cf_response = resp.json()
    except httpx.HTTPError as exc:
        logger.error("Cashfree API network error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach payment gateway. Please try again later.",
        )

    payment_session_id = cf_response.get("payment_session_id")
    cashfree_order_id = cf_response.get("cf_order_id")

    if not payment_session_id:
        logger.error("Cashfree response missing payment_session_id: %s", cf_response)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Payment gateway returned an incomplete response.",
        )

    # Persist PaymentOrder
    payment_order = PaymentOrder(
        user_id=user.id,
        order_id=order_id,
        cashfree_order_id=cashfree_order_id,
        payment_session_id=payment_session_id,
        amount_paise=amount_paise,
        currency="INR",
        status="CREATED",
        plan_type=plan_type,
    )
    db.add(payment_order)
    db.commit()
    db.refresh(payment_order)

    logger.info(
        "Payment order created: order_id=%s user=%s plan=%s amount=INR%.2f",
        order_id,
        user.id,
        plan_type,
        amount_rupees,
    )

    return {
        "order_id": order_id,
        "payment_session_id": payment_session_id,
        "amount": amount_rupees,
        "currency": "INR",
        "plan_type": plan_type,
    }


# ---------------------------------------------------------------------------
# 2. Verify payment
# ---------------------------------------------------------------------------

async def verify_payment(db: Session, order_id: str, user_id) -> dict:
    """
    Verify an order's payment status against Cashfree and, if paid,
    activate the subscription, upgrade the user tier, and provision credits.
    """
    # Look up order
    payment_order = (
        db.query(PaymentOrder)
        .filter(PaymentOrder.order_id == order_id)
        .first()
    )
    if not payment_order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment order not found.",
        )

    # Ownership check
    if str(payment_order.user_id) != str(user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to verify this order.",
        )

    # Already completed — idempotent
    if payment_order.status == "PAID":
        return {
            "status": "PAID",
            "order_id": order_id,
            "plan_type": payment_order.plan_type,
            "message": "Payment already verified.",
        }

    # Query Cashfree for latest order status
    base_url = _get_cashfree_base_url()
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{base_url}/orders/{order_id}",
                headers=_cashfree_headers(),
            )

        if resp.status_code != 200:
            logger.error(
                "Cashfree order fetch failed: status=%s body=%s",
                resp.status_code,
                resp.text,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to verify payment status with gateway.",
            )

        cf_order = resp.json()
    except httpx.HTTPError as exc:
        logger.error("Cashfree API network error during verify: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach payment gateway for verification.",
        )

    cf_status = cf_order.get("order_status", "").upper()

    if cf_status == "PAID":
        return await _activate_subscription(db, payment_order, cf_order)

    # Not yet paid — update status and return
    payment_order.status = cf_status or payment_order.status
    if cf_status in ("EXPIRED", "CANCELLED", "VOID"):
        payment_order.failure_reason = cf_order.get("order_note") or cf_status
    db.commit()

    logger.info(
        "Payment verify: order_id=%s status=%s (not paid)",
        order_id,
        cf_status,
    )

    return {
        "status": cf_status,
        "order_id": order_id,
        "plan_type": payment_order.plan_type,
        "message": f"Payment status is {cf_status}.",
    }


async def _activate_subscription(db: Session, payment_order: PaymentOrder, cf_order: dict) -> dict:
    """
    Atomically activate subscription, upgrade user tier, and provision credits.

    Uses a savepoint so a partial failure in credit provisioning does not
    leave the subscription in an inconsistent state.
    """
    plan_type = payment_order.plan_type
    plan = PLAN_PRICING[plan_type]
    now = datetime.now(timezone.utc)
    period_end = now + timedelta(days=30)

    # Extract payment details from Cashfree response
    payments = cf_order.get("order_payments") or cf_order.get("payments") or []
    cf_payment_id = None
    payment_method = None
    if payments and isinstance(payments, list) and len(payments) > 0:
        first_payment = payments[0]
        cf_payment_id = first_payment.get("cf_payment_id")
        payment_method = first_payment.get("payment_method", {})
        if isinstance(payment_method, dict):
            payment_method = json.dumps(payment_method)

    # If no payment details in order response, try the cf_order_id
    if not cf_payment_id:
        cf_payment_id = cf_order.get("cf_order_id")

    try:
        savepoint = db.begin_nested()

        # 1. Update PaymentOrder
        payment_order.status = "PAID"
        payment_order.cf_payment_id = cf_payment_id
        payment_order.payment_method = payment_method

        # 2. Create or update Subscription
        subscription = (
            db.query(Subscription)
            .filter(Subscription.user_id == payment_order.user_id)
            .first()
        )
        if subscription:
            subscription.plan_type = plan_type
            subscription.status = "active"
            subscription.amount_paise = payment_order.amount_paise
            subscription.current_period_start = now
            subscription.current_period_end = period_end
            subscription.cancelled_at = None
            subscription.cancel_reason = None
        else:
            subscription = Subscription(
                user_id=payment_order.user_id,
                plan_type=plan_type,
                status="active",
                amount_paise=payment_order.amount_paise,
                current_period_start=now,
                current_period_end=period_end,
            )
            db.add(subscription)
            db.flush()

        # Link order to subscription
        payment_order.subscription_id = subscription.id

        # 3. Upgrade user tier
        user = db.query(User).filter(User.id == payment_order.user_id).first()
        if user:
            user.subscription_tier = plan_type

        # 4. Provision credits atomically (SELECT FOR UPDATE)
        credit = (
            db.query(UserCredit)
            .filter(UserCredit.user_id == payment_order.user_id)
            .with_for_update()
            .first()
        )
        if not credit:
            credit = UserCredit(
                user_id=payment_order.user_id,
                total_credits=plan["credits"],
                used_credits=0,
            )
            db.add(credit)
            db.flush()
            credits_granted = plan["credits"]
        else:
            tier_default = plan["credits"]
            if tier_default > credit.total_credits:
                credits_granted = tier_default - credit.total_credits
                credit.total_credits = tier_default
            else:
                # Reset used credits on renewal (they paid again)
                credits_granted = tier_default
                credit.total_credits = tier_default
                credit.used_credits = 0

        # 5. Record credit transaction
        tx = CreditTransaction(
            user_id=payment_order.user_id,
            amount=credits_granted,
            transaction_type="tier_upgrade",
            description=(
                f"Subscription payment — {plan['label']} plan. "
                f"{credits_granted} credits provisioned."
            ),
        )
        db.add(tx)

        savepoint.commit()
        db.commit()

    except Exception:
        db.rollback()
        logger.exception(
            "Failed to activate subscription for order_id=%s",
            payment_order.order_id,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment received but subscription activation failed. Please contact support.",
        )

    logger.info(
        "Subscription activated: user=%s plan=%s credits=%d period_end=%s",
        payment_order.user_id,
        plan_type,
        credits_granted,
        period_end.isoformat(),
    )

    try:
        user = db.query(User).filter(User.id == payment_order.user_id).first()
        await send_admin_payment_received_email(
            customer_email=user.email if user else "unknown",
            username=user.username if user else None,
            plan_type=plan_type,
            order_id=payment_order.order_id,
            amount_display=f"INR {payment_order.amount_paise / 100:,.2f}",
            payment_status="PAID",
            payment_method=payment_order.payment_method,
        )
    except Exception:
        logger.exception("Failed to dispatch admin payment notification for order_id=%s", payment_order.order_id)

    return {
        "status": "PAID",
        "order_id": payment_order.order_id,
        "plan_type": plan_type,
        "credits_granted": credits_granted,
        "subscription_end": period_end.isoformat(),
        "message": f"Payment successful. {plan['label']} plan activated with {credits_granted} credits.",
    }


# ---------------------------------------------------------------------------
# 3. Webhook handling
# ---------------------------------------------------------------------------

async def handle_webhook(db: Session, payload: dict, signature: str) -> bool:
    """
    Process a Cashfree payment webhook.

    1. Verify HMAC-SHA256 signature.
    2. Store raw payload.
    3. If payment success, activate subscription via verify_payment.
    4. Mark webhook processed.
    """
    webhook_record = None
    order_id = None

    try:
        # Extract identifiers before signature check for logging
        event_type = payload.get("type", payload.get("event", "unknown"))
        data = payload.get("data", {})
        order_data = data.get("order", {})
        order_id = order_data.get("order_id")
        payment_data = data.get("payment", {})
        cf_payment_id = payment_data.get("cf_payment_id")

        # Persist raw webhook immediately (even if signature fails)
        webhook_record = PaymentWebhook(
            event_type=event_type,
            order_id=order_id,
            cf_payment_id=cf_payment_id,
            payload=payload,
            processed=False,
        )
        db.add(webhook_record)
        db.commit()
        db.refresh(webhook_record)

        # Verify signature
        payload_str = json.dumps(payload, separators=(",", ":"), sort_keys=True)
        if not verify_webhook_signature(payload_str, signature):
            logger.warning(
                "Webhook signature verification failed: order_id=%s",
                order_id,
            )
            webhook_record.error_message = "Signature verification failed"
            db.commit()
            return False

        # Process based on event type
        is_payment_success = (
            event_type in ("PAYMENT_SUCCESS_WEBHOOK", "payment.captured")
            or (
                event_type == "PAYMENT_STATUS"
                and payment_data.get("payment_status") == "SUCCESS"
            )
        )

        if is_payment_success and order_id:
            # Look up order to get user_id
            payment_order = (
                db.query(PaymentOrder)
                .filter(PaymentOrder.order_id == order_id)
                .first()
            )
            if payment_order:
                await verify_payment(db, order_id, payment_order.user_id)
            else:
                logger.warning(
                    "Webhook for unknown order_id=%s", order_id
                )
                webhook_record.error_message = f"PaymentOrder not found for order_id={order_id}"
                db.commit()
                return False
        else:
            logger.info(
                "Webhook received but no action taken: event=%s order=%s",
                event_type,
                order_id,
            )

        # Mark processed
        webhook_record.processed = True
        webhook_record.error_message = None
        db.commit()

        logger.info(
            "Webhook processed: event=%s order_id=%s",
            event_type,
            order_id,
        )
        return True

    except Exception:
        logger.exception(
            "Webhook processing error: order_id=%s", order_id
        )
        if webhook_record:
            try:
                webhook_record.error_message = "Internal processing error"
                webhook_record.processed = False
                db.commit()
            except Exception:
                db.rollback()
        return False


# ---------------------------------------------------------------------------
# 4. Webhook signature verification
# ---------------------------------------------------------------------------

def verify_webhook_signature(payload_str: str, signature: str) -> bool:
    """
    Verify Cashfree webhook HMAC-SHA256 signature.

    Cashfree signs the raw body with the secret key. We recompute and
    compare in constant time to prevent timing attacks.
    """
    if not signature:
        logger.warning("Missing webhook signature")
        return False

    _, secret = _get_cashfree_credentials()
    if not secret:
        logger.error("CASHFREE_SECRET_KEY not configured — cannot verify webhook")
        return False

    computed = hmac.new(
        secret.encode("utf-8"),
        payload_str.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(computed, signature)


# ---------------------------------------------------------------------------
# 5. Get active subscription
# ---------------------------------------------------------------------------

def get_active_subscription(db: Session, user_id) -> Subscription | None:
    """Return the active subscription for a user, or None."""
    return (
        db.query(Subscription)
        .filter(
            Subscription.user_id == user_id,
            Subscription.status == "active",
        )
        .first()
    )


# ---------------------------------------------------------------------------
# 6. Cancel subscription
# ---------------------------------------------------------------------------

def cancel_subscription(
    db: Session, user_id, reason: str = None
) -> Subscription:
    """
    Mark an active subscription as cancelled.

    The user retains access until current_period_end. Actual tier downgrade
    happens when check_expired_subscriptions() runs after the period ends.
    """
    subscription = get_active_subscription(db, user_id)
    if not subscription:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active subscription found.",
        )

    subscription.status = "cancelled"
    subscription.cancelled_at = datetime.now(timezone.utc)
    subscription.cancel_reason = reason
    db.commit()
    db.refresh(subscription)

    logger.info(
        "Subscription cancelled: user=%s plan=%s reason=%s period_end=%s",
        user_id,
        subscription.plan_type,
        reason,
        subscription.current_period_end,
    )

    return subscription


# ---------------------------------------------------------------------------
# 7. Payment history
# ---------------------------------------------------------------------------

def get_payment_history(db: Session, user_id, limit: int = 20) -> list:
    """Return recent payment orders for a user, newest first."""
    orders = (
        db.query(PaymentOrder)
        .filter(PaymentOrder.user_id == user_id)
        .order_by(PaymentOrder.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "order_id": o.order_id,
            "plan_type": o.plan_type,
            "amount_paise": o.amount_paise,
            "amount_display": f"INR {o.amount_paise / 100:.2f}",
            "currency": o.currency,
            "status": o.status,
            "payment_method": o.payment_method,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }
        for o in orders
    ]


# ---------------------------------------------------------------------------
# 8. Expire stale subscriptions (cron / startup)
# ---------------------------------------------------------------------------

def check_expired_subscriptions(db: Session) -> int:
    """
    Find subscriptions past their current_period_end and downgrade users.

    Covers two cases:
    - Active subscriptions that were not renewed.
    - Cancelled subscriptions whose grace period has ended.

    Returns the number of subscriptions expired.
    """
    now = datetime.now(timezone.utc)

    expired_subs = (
        db.query(Subscription)
        .filter(
            Subscription.status.in_(["active", "cancelled"]),
            Subscription.current_period_end < now,
        )
        .all()
    )

    if not expired_subs:
        return 0

    count = 0
    for sub in expired_subs:
        try:
            # Downgrade user to free tier
            user = db.query(User).filter(User.id == sub.user_id).first()
            if user and user.subscription_tier != "free":
                user.subscription_tier = "free"
                logger.info(
                    "User %s downgraded to free (subscription %s expired)",
                    user.id,
                    sub.id,
                )

            sub.status = "expired"
            db.commit()
            count += 1

        except Exception:
            db.rollback()
            logger.exception(
                "Failed to expire subscription %s for user %s",
                sub.id,
                sub.user_id,
            )

    logger.info("Expired %d subscriptions", count)
    return count
