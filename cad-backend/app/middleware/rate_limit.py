"""
Rate limiting middleware using slowapi
"""
import logging
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from fastapi import Request
from starlette.responses import JSONResponse

from app.core.config import settings

logger = logging.getLogger(__name__)


def _get_rate_limit_key(request: Request) -> str:
    """
    Rate limit key function.
    Uses IP address as the key for unauthenticated requests.
    For authenticated requests, uses user ID if available in request state.
    """
    # If user was resolved by auth middleware, use user_id
    user = getattr(request.state, "current_user", None)
    if user:
        return str(user.id)
    return get_remote_address(request)


# Choose storage backend: Redis for shared multi-worker limits, memory as fallback
if settings.REDIS_URL:
    _storage_uri = settings.REDIS_URL
else:
    logger.warning(
        "REDIS_URL not set — rate-limit counters are per-process. "
        "With multiple uvicorn workers each worker enforces limits independently."
    )
    _storage_uri = "memory://"

# Create limiter instance
limiter = Limiter(
    key_func=_get_rate_limit_key,
    default_limits=[settings.RATE_LIMIT_GLOBAL],
    storage_uri=_storage_uri,
)


def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Custom handler for rate limit exceeded errors."""
    return JSONResponse(
        status_code=429,
        content={
            "detail": "Rate limit exceeded. Please slow down.",
            "retry_after": str(exc.detail),
        },
    )


def get_tier_limit() -> str:
    """
    Rate limit provider for slowapi.
    slowapi calls limit providers with zero arguments, so we can't access
    the request here. Use the most generous limit as the global ceiling;
    the credit system enforces the real per-user budget.
    """
    return settings.RATE_LIMIT_ENTERPRISE
