"""
Credit dependency for generation endpoints.
Chains verified-user check + credit deduction.
"""
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_verified_user
from app.models.user import User
from app.services.credit_service import check_and_deduct_credit


def require_credit(
    request: Request,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
) -> User:
    """
    FastAPI dependency that:
    1. Ensures user is authenticated and email-verified
    2. Deducts one credit (raises 402 if insufficient)
    Returns the User object.
    """
    # Extract session_id from request body or query params if available
    session_id = request.query_params.get("session_id")

    check_and_deduct_credit(db, current_user, session_id=session_id, action="generation")
    return current_user
