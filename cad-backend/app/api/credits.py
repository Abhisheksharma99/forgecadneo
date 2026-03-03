"""
User-facing credit endpoints
"""
from __future__ import annotations
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.credit import CreditTransaction
from app.services.credit_service import get_credit_balance
from app.schemas.credit import CreditBalanceResponse, CreditTransactionResponse

router = APIRouter(prefix="/api/credits", tags=["credits"])


@router.get("/balance", response_model=CreditBalanceResponse)
def balance(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get current user's credit balance."""
    return get_credit_balance(db, current_user.id)


@router.get("/history", response_model=list[CreditTransactionResponse])
def history(
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get credit transaction history for current user."""
    txns = (
        db.query(CreditTransaction)
        .filter(CreditTransaction.user_id == current_user.id)
        .order_by(CreditTransaction.created_at.desc())
        .limit(limit)
        .all()
    )
    return txns
