"""
Credit system service — check, deduct, grant credits
"""
import logging
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.credit import UserCredit, CreditTransaction
from app.models.user import User

logger = logging.getLogger(__name__)

FREE_TIER_CREDITS = 3


def initialize_user_credits(db: Session, user_id) -> UserCredit:
    """Create initial credit record for a new user (3 free credits)."""
    existing = db.query(UserCredit).filter(UserCredit.user_id == user_id).first()
    if existing:
        return existing

    credit = UserCredit(user_id=user_id, total_credits=FREE_TIER_CREDITS, used_credits=0)
    db.add(credit)

    tx = CreditTransaction(
        user_id=user_id,
        amount=FREE_TIER_CREDITS,
        transaction_type="signup_bonus",
        description=f"Welcome bonus — {FREE_TIER_CREDITS} free AI generation credits",
    )
    db.add(tx)
    db.commit()
    db.refresh(credit)
    return credit


def get_credit_balance(db: Session, user_id) -> dict:
    """Return {total_credits, used_credits, remaining} for a user."""
    credit = db.query(UserCredit).filter(UserCredit.user_id == user_id).first()
    if not credit:
        credit = initialize_user_credits(db, user_id)

    return {
        "total_credits": credit.total_credits,
        "used_credits": credit.used_credits,
        "remaining": credit.total_credits - credit.used_credits,
    }


def check_and_deduct_credit(db: Session, user: User, session_id: str = None, action: str = "generation"):
    """
    Check if user has credits and deduct one.
    Enterprise tier users get unlimited credits (still logged).
    Raises HTTP 402 if insufficient credits.
    """
    credit = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    if not credit:
        credit = initialize_user_credits(db, user.id)

    is_unlimited = user.subscription_tier == "enterprise" or getattr(user, 'is_admin', False)
    remaining = credit.total_credits - credit.used_credits

    if not is_unlimited and remaining <= 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Insufficient credits. Please contact your administrator to get more credits.",
        )

    # Deduct
    credit.used_credits += 1
    tx = CreditTransaction(
        user_id=user.id,
        amount=-1,
        transaction_type=action,
        description=f"AI {action}",
        session_id=session_id,
    )
    db.add(tx)
    db.commit()


def grant_credits(db: Session, user_id, amount: int, admin_id, description: str = None) -> dict:
    """Admin grants credits to a user."""
    credit = db.query(UserCredit).filter(UserCredit.user_id == user_id).first()
    if not credit:
        credit = initialize_user_credits(db, user_id)

    credit.total_credits += amount

    tx = CreditTransaction(
        user_id=user_id,
        amount=amount,
        transaction_type="admin_grant",
        description=description or f"Admin granted {amount} credits",
        admin_user_id=admin_id,
    )
    db.add(tx)
    db.commit()

    return {
        "total_credits": credit.total_credits,
        "used_credits": credit.used_credits,
        "remaining": credit.total_credits - credit.used_credits,
    }
