"""
Credit dependency for generation endpoints.
Chains verified-user check + credit deduction.
Org-aware: deducts from org pool if user belongs to an organization.
"""
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_verified_user
from app.models.user import User
from app.services.credit_service import (
    check_and_deduct_credit,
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


def require_credit(
    request: Request,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> User:
    """
    FastAPI dependency that:
    1. Ensures user is authenticated and email-verified
    2. Checks org membership — deducts from org pool if applicable
    3. Otherwise deducts from personal credits (raises 402 if insufficient)
    Returns the User object.
    """
    session_id = request.query_params.get("session_id")

    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, current_user, session_id=session_id, action="generation")
        return current_user

    # Fallback to personal credits
    check_and_deduct_credit(db, current_user, session_id=session_id, action="generation")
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
    # Extract session_id from path params or query params
    session_id = request.path_params.get("session_id") or request.query_params.get("session_id")

    # Check if this refinement is free under the user's tier
    if session_id and should_skip_credit_for_refinement(db, current_user, session_id):
        # Log a 0-amount audit transaction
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

    # Not free — deduct like a normal credit (org-aware)
    org, membership = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
        deduct_org_credit(db, org, current_user, session_id=session_id, action="chat_refine")
        return current_user

    check_and_deduct_credit(db, current_user, session_id=session_id, action="chat_refine")
    return current_user
