"""
Credit dependencies for generation endpoints.

Two patterns:
  1. require_credit_available — checks credits exist (raises 402 if not), does NOT deduct.
     Use this as Depends() on generation endpoints, then call deduct_credit_for_user()
     after the AI call succeeds.
  2. require_credit_chat_refine — handles free-refinement tiers and deducts immediately
     (chat refinements are cheap, so upfront deduction is acceptable).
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
    """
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
    """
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
    Credit dependency for chat-refine endpoints.
    Checks the user's tier free-refinement allowance before deducting.
    """
    session_id = request.path_params.get("session_id") or request.query_params.get("session_id")

    if session_id and should_skip_credit_for_refinement(db, current_user, session_id):
        tx = CreditTransaction(
            user_id=current_user.id,
            amount=0,
            transaction_type="free_refinement",
            description="Free chat refinement (tier allowance)",
            session_id=session_id,
        )
        db.add(tx)
        db.commit()
        return current_user

    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, current_user, session_id=session_id, action="chat_refine")
        return current_user

    from app.services.credit_service import check_and_deduct_credit
    check_and_deduct_credit(db, current_user, session_id=session_id, action="chat_refine")
    return current_user
