"""
User-facing credit endpoints
"""
from __future__ import annotations
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.core.tier_config import get_tier_config
from app.models.user import User
from app.models.credit import CreditTransaction
from app.services.credit_service import get_credit_balance
from app.schemas.credit import CreditBalanceResponse, CreditTransactionResponse, RefinementInfoResponse

router = APIRouter(prefix="/api/credits", tags=["credits"])


@router.get("/balance", response_model=CreditBalanceResponse)
def balance(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get current user's credit balance with tier info."""
    bal = get_credit_balance(db, current_user.id)
    tier = current_user.subscription_tier or "free"
    cfg = get_tier_config(tier)
    return {
        **bal,
        "subscription_tier": tier,
        "tier_label": cfg["label"],
        "tier_default_credits": cfg["default_credits"],
        "free_refinements_per_session": cfg["free_refinements_per_session"],
    }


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


@router.get("/refinement-info/{session_id}", response_model=RefinementInfoResponse)
def refinement_info(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get free refinement usage info for a session."""
    tier = current_user.subscription_tier or "free"
    cfg = get_tier_config(tier)
    free_limit = cfg["free_refinements_per_session"]

    # Count refinements used in this session
    used = (
        db.query(CreditTransaction)
        .filter(
            CreditTransaction.user_id == current_user.id,
            CreditTransaction.session_id == session_id,
            CreditTransaction.transaction_type.in_(["chat_refine", "free_refinement"]),
        )
        .count()
    )

    # -1 = unlimited
    if free_limit == -1:
        return {
            "free_limit": -1,
            "used": used,
            "remaining": -1,
            "next_costs_credit": False,
        }

    remaining = max(0, free_limit - used)
    return {
        "free_limit": free_limit,
        "used": used,
        "remaining": remaining,
        "next_costs_credit": remaining == 0,
    }
