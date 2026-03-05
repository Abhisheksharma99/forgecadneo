"""
API Key management endpoints
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.api_key import CreateApiKeyRequest, ApiKeyResponse, ApiKeyCreatedResponse
from app.services.api_key_service import create_api_key, list_api_keys, revoke_api_key
from app.services.activity_service import log_activity

router = APIRouter(prefix="/api/keys", tags=["api-keys"])


@router.post("/", response_model=ApiKeyCreatedResponse, status_code=201)
def api_create_key(
    body: CreateApiKeyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new API key. The raw key is returned ONCE in this response."""
    api_key, raw_key = create_api_key(
        db, current_user.id, body.name, body.scopes, body.expires_in_days
    )
    log_activity(db, current_user.id, "create_api_key", "api_key", api_key.id, {"name": body.name})
    return ApiKeyCreatedResponse(
        id=api_key.id,
        name=api_key.name,
        key_prefix=api_key.key_prefix,
        scopes=api_key.scopes,
        is_active=api_key.is_active,
        last_used=api_key.last_used,
        expires_at=api_key.expires_at,
        created_at=api_key.created_at,
        raw_key=raw_key,
    )


@router.get("/", response_model=list[ApiKeyResponse])
def api_list_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all API keys (prefix + metadata only, NOT the full key)."""
    return list_api_keys(db, current_user.id)


@router.delete("/{key_id}")
def api_revoke_key(
    key_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke an API key."""
    revoke_api_key(db, key_id, current_user.id)
    log_activity(db, current_user.id, "revoke_api_key", "api_key", key_id)
    return {"message": "API key revoked"}
