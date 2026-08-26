"""
Credit dependencies for generation endpoints.

Two patterns:
  1. require_credit_available — checks credits exist (raises 402 if not), does NOT deduct.
     Use this as Depends() on generation endpoints, then call deduct_credit_for_user()
     after the AI call succeeds.
  2. require_credit_chat_refine — checks credits/free-refinement allowance (raises 402
     if neither), does NOT deduct. Call deduct_credit_for_chat_refine() after success.
"""
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_verified_user
from app.models.user import User
from app.services.credit_service import (
    check_credit_available,
    deduct_credit,
    deduct_org_credit,
    should_skip_credit_for_refinement,
)
from app.models.credit import CreditTransaction


def _get_org_and_membership(db, user_id):
    """Helper: return (org, membership) or (None, None)."""
    from app.models.organization import OrganizationMember, Organization

    membership = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == user_id
    ).first()
    if membership:
        org = db.query(Organization).filter(Organization.id == membership.org_id).first()
        if org and org.is_active:
            return org, membership
    return None, None


def user_has_byok(user) -> bool:
    """True if the user has a usable BYOK OpenRouter key on file: their
    generations bill their key, so paid models unlock and app credits are
    neither required nor consumed. A stored key that no longer decrypts
    (JWT_SECRET_KEY rotated) counts as absent — the user re-enters it."""
    enc = getattr(user, "openrouter_key_encrypted", None)
    if not enc:
        return False
    try:
        from app.core.crypto import decrypt_secret
        decrypt_secret(enc)
        return True
    except ValueError:
        return False


def user_can_use_paid_models(db, user) -> bool:
    """Paying user = pro/enterprise tier, admin, BYOK key on file, or member
    of an org whose credit pool has remaining credits (the org is paying)."""
    if user.subscription_tier in ("pro", "enterprise") or getattr(user, "is_admin", False):
        return True
    if user_has_byok(user):
        return True
    org, _ = _get_org_and_membership(db, user.id)
    return bool(org and (org.total_credits - org.used_credits) > 0)


def assert_model_allowed(db, user, model_key) -> bool:
    """Gate an explicitly requested model against the user's entitlement.

    Raises 402 if a non-paying user requested a paid model. Returns allow_paid
    so callers compute entitlement exactly once and thread it into route_chat.
    Unknown model keys are ignored here — downstream validation handles them.

    BYOK side effect: if the user has their own OpenRouter key, it is decrypted
    and activated for this request context (set_byok_key), so every downstream
    openrouter_chat call bills the user's key. Callers already invoke this in
    the endpoint's async context before dispatching to the agent thread, which
    is exactly where the contextvar must be set.
    """
    from fastapi import HTTPException, status
    from app.ai.multi_model_client import get_model_config, set_byok_key

    if user_has_byok(user):
        from app.core.crypto import decrypt_secret
        set_byok_key(decrypt_secret(user.openrouter_key_encrypted))
        return True

    allow_paid = user_can_use_paid_models(db, user)
    if model_key and not allow_paid:
        try:
            cfg = get_model_config(model_key)
        except ValueError:
            return allow_paid
        if cfg.cost_tier != "free":
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Model '{cfg.name}' requires a Pro or Enterprise plan. "
                       "Choose a free model or upgrade your plan.",
            )
    return allow_paid


def _check_geofence(request, db, org_id):
    """Raise 403 if user's location is blocked by org geofence."""
    from app.services.org_service import validate_geofence
    from fastapi import HTTPException, status

    geo_country = getattr(request.state, "geo_country", None)
    if not validate_geofence(db, org_id, geo_country):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: your location is not permitted by your organization's policy.",
        )


def _check_org_credit_available(db, org, user):
    """Check org pool has credits (without deducting). Raise 402 if not."""
    from fastapi import HTTPException, status

    is_unlimited = user.subscription_tier == "enterprise" or getattr(user, 'is_admin', False)
    if is_unlimited:
        return
    remaining = org.total_credits - org.used_credits
    if remaining <= 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Organization has no credits remaining. Contact your administrator.",
        )


def require_credit_available(
    request: Request,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> User:
    """
    FastAPI dependency that checks credit availability WITHOUT deducting.
    Use deduct_credit_for_user() after successful generation.
    BYOK users skip credit checks — their generations bill their own key.
    """
    if user_has_byok(current_user):
        return current_user

    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        _check_org_credit_available(db, org, current_user)
        return current_user

    check_credit_available(db, current_user)
    return current_user


def deduct_credit_for_user(db: Session, user: User, request: Request = None, session_id: str = None, action: str = "generation"):
    """
    Call this AFTER successful generation to deduct 1 credit.
    Org-aware: deducts from org pool if user belongs to one.
    No-op for BYOK users — the generation was billed to their own key.
    """
    if user_has_byok(user):
        return

    org, membership = _get_org_and_membership(db, user.id)
    if org:
        if request:
            _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, user, session_id=session_id, action=action)
        return

    deduct_credit(db, user, session_id=session_id, action=action)


# Keep legacy require_credit for backwards compat (upfront deduction)
def require_credit(
    request: Request,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> User:
    """Legacy: checks AND deducts upfront. Prefer require_credit_available + deduct_credit_for_user."""
    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, current_user, session_id=None, action="generation")
        return current_user

    from app.services.credit_service import check_and_deduct_credit
    check_and_deduct_credit(db, current_user, session_id=None, action="generation")
    return current_user


def require_credit_chat_refine(
    request: Request,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> User:
    """
    Credit dependency for chat-refine endpoints: checks WITHOUT deducting.

    Deduction happens after the refinement succeeds via
    deduct_credit_for_chat_refine() — so a 402 from the model paywall gate (or
    a failed refinement) never costs the user a credit or their free-refinement
    allowance.
    """
    if user_has_byok(current_user):
        return current_user

    session_id = request.path_params.get("session_id") or request.query_params.get("session_id")

    if session_id and should_skip_credit_for_refinement(db, current_user, session_id):
        return current_user  # free-refinement allowance available

    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        _check_org_credit_available(db, org, current_user)
        return current_user

    check_credit_available(db, current_user)
    return current_user


def deduct_credit_for_chat_refine(db: Session, user: User, request: Request = None, session_id: str = None):
    """
    Call AFTER a successful chat refinement. Records a free-refinement
    transaction while the tier allowance lasts, otherwise deducts a credit
    (org pool if the user belongs to one).
    No-op for BYOK users — the refinement was billed to their own key.
    """
    if user_has_byok(user):
        return

    if session_id and should_skip_credit_for_refinement(db, user, session_id):
        tx = CreditTransaction(
            user_id=user.id,
            amount=0,
            transaction_type="free_refinement",
            description="Free chat refinement (tier allowance)",
            session_id=session_id,
        )
        db.add(tx)
        db.commit()
        return

    org, membership = _get_org_and_membership(db, user.id)
    if org:
        if request:
            _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, user, session_id=session_id, action="chat_refine")
        return

    from app.services.credit_service import check_and_deduct_credit
    check_and_deduct_credit(db, user, session_id=session_id, action="chat_refine")
