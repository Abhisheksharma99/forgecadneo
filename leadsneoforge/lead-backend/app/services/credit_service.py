"""
Credit system service — check, deduct, grant credits
"""
import logging
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.credit import UserCredit, CreditTransaction
from app.models.user import User
from app.core.tier_config import get_tier_config

logger = logging.getLogger(__name__)


def initialize_user_credits(db: Session, user_id, amount: int = None, tier: str = "free") -> UserCredit:
    """Create initial credit record for a new user. Uses tier-based default if no amount given."""
    existing = db.query(UserCredit).filter(UserCredit.user_id == user_id).first()
    if existing:
        return existing

    credits = amount if amount is not None else get_tier_config(tier)["default_credits"]
    credit = UserCredit(user_id=user_id, total_credits=credits, used_credits=0)
    db.add(credit)

    tx = CreditTransaction(
        user_id=user_id,
        amount=credits,
        transaction_type="signup_bonus",
        description=f"Welcome bonus — {credits} free AI generation credits ({tier} tier)",
    )
    db.add(tx)
    db.commit()
    db.refresh(credit)
    return credit


def provision_tier_credits(db: Session, user_id, new_tier: str, admin_id=None) -> dict | None:
    """
    Called when admin changes a user's tier.
    Grants the difference between new tier default and current total (only if new > current).
    Returns the grant info dict or None if no grant needed.
    """
    tier_cfg = get_tier_config(new_tier)
    new_default = tier_cfg["default_credits"]

    credit = db.query(UserCredit).filter(UserCredit.user_id == user_id).first()
    if not credit:
        credit = initialize_user_credits(db, user_id, tier=new_tier)
        return {
            "credits_granted": credit.total_credits,
            "total_credits": credit.total_credits,
            "remaining": credit.total_credits - credit.used_credits,
        }

    if new_default <= credit.total_credits:
        return None  # current total already meets or exceeds new tier default

    grant = new_default - credit.total_credits
    credit.total_credits += grant

    tx = CreditTransaction(
        user_id=user_id,
        amount=grant,
        transaction_type="tier_upgrade",
        description=f"Tier upgrade to {tier_cfg['label']} — {grant} credits provisioned",
        admin_user_id=admin_id,
    )
    db.add(tx)
    db.commit()

    return {
        "credits_granted": grant,
        "total_credits": credit.total_credits,
        "remaining": credit.total_credits - credit.used_credits,
    }


def should_skip_credit_for_refinement(db: Session, user: User, session_id: str) -> bool:
    """
    Check whether a chat refinement should be free based on the user's tier allowance.
    Returns True if within the free limit (caller should skip credit deduction).
    """
    tier_cfg = get_tier_config(user.subscription_tier or "free")
    free_limit = tier_cfg["free_refinements_per_session"]

    # -1 means unlimited free refinements (enterprise)
    if free_limit == -1:
        return True

    # 0 means no free refinements (free tier)
    if free_limit == 0:
        return False

    # Count how many chat_refine / free_refinement transactions exist for this session
    refinement_count = (
        db.query(CreditTransaction)
        .filter(
            CreditTransaction.user_id == user.id,
            CreditTransaction.session_id == session_id,
            CreditTransaction.transaction_type.in_(["chat_refine", "free_refinement"]),
        )
        .count()
    )

    return refinement_count < free_limit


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


def check_credit_available(db: Session, user: User):
    """
    Check if user has credits available. Raises HTTP 402 if not.
    Does NOT deduct — call deduct_credit() after successful generation.
    """
    is_unlimited = user.subscription_tier == "enterprise" or getattr(user, 'is_admin', False)
    if is_unlimited:
        return

    credit = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    if not credit:
        credit = initialize_user_credits(db, user.id)

    remaining = credit.total_credits - credit.used_credits
    if remaining <= 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Insufficient credits. Please contact your administrator to get more credits.",
        )


def deduct_credit(db: Session, user: User, session_id: str = None, action: str = "generation"):
    """
    Atomically deduct one credit after successful generation.
    Uses SELECT ... FOR UPDATE to prevent race conditions.
    """
    is_unlimited = user.subscription_tier == "enterprise" or getattr(user, 'is_admin', False)

    credit = (
        db.query(UserCredit)
        .filter(UserCredit.user_id == user.id)
        .with_for_update()
        .first()
    )
    if not credit:
        credit = initialize_user_credits(db, user.id)
        credit = (
            db.query(UserCredit)
            .filter(UserCredit.user_id == user.id)
            .with_for_update()
            .first()
        )

    remaining = credit.total_credits - credit.used_credits
    if not is_unlimited and remaining <= 0:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Insufficient credits. Please contact your administrator to get more credits.",
        )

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


def check_and_deduct_credit(db: Session, user: User, session_id: str = None, action: str = "generation"):
    """Legacy: atomically check + deduct. Prefer check_credit_available + deduct_credit."""
    deduct_credit(db, user, session_id=session_id, action=action)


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


def deduct_org_credit(db: Session, org, user, session_id: str = None, action: str = "generation"):
    """
    Atomically deduct a credit from the organization pool.
    Uses SELECT ... FOR UPDATE to prevent race conditions.
    """
    from app.models.organization import Organization

    locked_org = (
        db.query(Organization)
        .filter(Organization.id == org.id)
        .with_for_update()
        .first()
    )

    remaining = locked_org.total_credits - locked_org.used_credits
    is_unlimited = user.subscription_tier == "enterprise" or getattr(user, 'is_admin', False)

    if not is_unlimited and remaining <= 0:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Organization has no credits remaining. Contact your administrator.",
        )

    locked_org.used_credits += 1

    tx = CreditTransaction(
        user_id=user.id,
        org_id=org.id,
        amount=-1,
        transaction_type=action,
        description=f"AI {action} (org pool)",
        session_id=session_id,
    )
    db.add(tx)
    db.commit()
