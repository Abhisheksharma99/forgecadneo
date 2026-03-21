"""
API key management service
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from fastapi import HTTPException

from app.models.api_key import ApiKey
from app.models.user import User


def create_api_key(
    db: Session,
    user_id,
    name: str,
    scopes: list | None = None,
    expires_in_days: int | None = None,
) -> tuple[ApiKey, str]:
    """
    Create a new API key. Returns (ApiKey model, raw_key).
    The raw key is shown ONCE — only the hash is stored.
    """
    raw_key = f"fcn_{secrets.token_urlsafe(40)}"
    key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    key_prefix = raw_key[:12]

    expires_at = None
    if expires_in_days:
        expires_at = datetime.now(timezone.utc) + timedelta(days=expires_in_days)

    api_key = ApiKey(
        user_id=user_id,
        name=name,
        key_hash=key_hash,
        key_prefix=key_prefix,
        scopes=scopes or [],
        expires_at=expires_at,
    )
    db.add(api_key)
    db.commit()
    db.refresh(api_key)

    return api_key, raw_key


def list_api_keys(db: Session, user_id) -> list[ApiKey]:
    """List all API keys for a user (does NOT expose the raw key)."""
    return db.query(ApiKey).filter(
        ApiKey.user_id == user_id
    ).order_by(ApiKey.created_at.desc()).all()


def revoke_api_key(db: Session, key_id, user_id):
    """Revoke (deactivate) an API key."""
    api_key = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == user_id).first()
    if not api_key:
        raise HTTPException(status_code=404, detail="API key not found")
    api_key.is_active = False
    db.commit()


def validate_api_key(db: Session, raw_key: str) -> User | None:
    """Validate a raw API key and return the associated user, or None."""
    key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    api_key = db.query(ApiKey).filter(
        ApiKey.key_hash == key_hash,
        ApiKey.is_active == True,
    ).first()

    if not api_key:
        return None

    if api_key.expires_at and api_key.expires_at < datetime.now(timezone.utc):
        return None

    # Update last_used
    api_key.last_used = datetime.now(timezone.utc)

    user = db.query(User).filter(User.id == api_key.user_id).first()
    if user and user.is_active:
        db.commit()
        return user

    return None
