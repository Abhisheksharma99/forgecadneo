"""
Security utilities for JWT and password hashing
"""
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from jose import JWTError, JOSEError, jwt
from passlib.context import CryptContext
from fastapi import HTTPException, status, Depends, Request, Response
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.user import User

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Bearer token scheme (for backwards compatibility)
bearer_scheme = HTTPBearer(auto_error=False)

# Cookie names
ACCESS_TOKEN_COOKIE = "forgecad_access_token"
REFRESH_TOKEN_COOKIE = "forgecad_refresh_token"


def hash_password(password: str) -> str:
    """Hash a password using bcrypt"""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against its hash"""
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Create a JWT access token

    Args:
        data: Payload to encode (should include 'sub' with user_id)
        expires_delta: Token expiration time (default: 30 minutes)

    Returns:
        Encoded JWT token
    """
    to_encode = data.copy()

    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode.update({"exp": expire, "type": "access"})

    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt


def create_refresh_token(data: Dict[str, Any]) -> str:
    """
    Create a JWT refresh token

    Args:
        data: Payload to encode (should include 'sub' with user_id)

    Returns:
        Encoded JWT refresh token
    """
    import uuid
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    to_encode.update({"exp": expire, "type": "refresh", "jti": str(uuid.uuid4())})

    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt


def decode_token(token: str) -> Dict[str, Any]:
    """
    Decode and verify a JWT token

    Args:
        token: JWT token to decode

    Returns:
        Token payload

    Raises:
        HTTPException: If token is invalid or expired
    """
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except (JWTError, JOSEError) as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    """
    Set HTTP-only cookies for authentication tokens.

    These cookies are:
    - HttpOnly: Cannot be accessed by JavaScript (XSS protection)
    - Secure: Only sent over HTTPS (in production)
    - SameSite: Protects against CSRF attacks
    """
    # Access token cookie (shorter expiry)
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE,
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
        domain=settings.COOKIE_DOMAIN or None
    )

    # Refresh token cookie (longer expiry)
    response.set_cookie(
        key=REFRESH_TOKEN_COOKIE,
        value=refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        path="/",
        domain=settings.COOKIE_DOMAIN or None
    )


def clear_auth_cookies(response: Response) -> None:
    """Clear authentication cookies on logout."""
    response.delete_cookie(
        key=ACCESS_TOKEN_COOKIE,
        path="/",
        domain=settings.COOKIE_DOMAIN or None
    )
    response.delete_cookie(
        key=REFRESH_TOKEN_COOKIE,
        path="/",
        domain=settings.COOKIE_DOMAIN or None
    )


def get_token_from_request(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = None
) -> Optional[str]:
    """
    Extract access token from request.

    Priority:
    1. HTTP-only cookie (most secure)
    2. Authorization header (for API clients)

    Returns None if no token found.
    Note: X-API-Key is handled separately in get_current_user.
    """
    # First, try cookie (preferred for web clients)
    token = request.cookies.get(ACCESS_TOKEN_COOKIE)
    if token:
        return token

    # Fallback to Authorization header (for API clients/mobile)
    if credentials:
        return credentials.credentials

    return None


def _get_user_from_api_key(request: Request, db: Session) -> Optional[User]:
    """
    Validate X-API-Key header and return the associated User, or None.
    """
    api_key_raw = request.headers.get("X-API-Key")
    if not api_key_raw:
        return None

    import hashlib
    from datetime import datetime, timezone
    from app.models.api_key import ApiKey

    key_hash = hashlib.sha256(api_key_raw.encode()).hexdigest()
    api_key = db.query(ApiKey).filter(
        ApiKey.key_hash == key_hash,
        ApiKey.is_active == True,
    ).first()

    if not api_key:
        return None

    # Check expiration
    if api_key.expires_at and api_key.expires_at < datetime.now(timezone.utc):
        return None

    # Update last_used
    api_key.last_used = datetime.now(timezone.utc)
    db.commit()

    user = db.query(User).filter(User.id == api_key.user_id).first()
    if user and user.is_active:
        return user
    return None


def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db)
) -> User:
    """
    Dependency to get the current authenticated user.

    Supports both:
    - HTTP-only cookies (web clients)
    - Authorization header (API clients)

    Args:
        request: FastAPI request object
        credentials: Optional Bearer token from request header
        db: Database session

    Returns:
        Current user object

    Raises:
        HTTPException: If token is invalid or user not found
    """
    token = get_token_from_request(request, credentials)

    if not token:
        # Try API key as final fallback
        api_key_user = _get_user_from_api_key(request, db)
        if api_key_user:
            return api_key_user
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_token(token)

    # Verify token type
    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type",
        )

    # Get user ID from token
    user_id: str = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
        )

    # Fetch user from database
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    return user


def get_optional_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db)
) -> Optional[User]:
    """
    Dependency to get the current user if authenticated, or None if not.

    Use this for endpoints that work for both authenticated and unauthenticated users.
    """
    token = get_token_from_request(request, credentials)

    if not token:
        return None

    try:
        payload = decode_token(token)

        if payload.get("type") != "access":
            return None

        user_id = payload.get("sub")
        if not user_id:
            return None

        user = db.query(User).filter(User.id == user_id).first()
        if user and user.is_active:
            return user
    except:
        pass

    return None


def get_current_active_user(current_user: User = Depends(get_current_user)) -> User:
    """
    Dependency to get the current active user
    Useful for endpoints that require active status
    """
    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user",
        )
    return current_user


def get_verified_user(current_user: User = Depends(get_current_user)) -> User:
    """Requires the user to have a verified email"""
    if not current_user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Email not verified. Please check your inbox and verify your email.",
        )
    return current_user


def get_current_admin_user(current_user: User = Depends(get_current_user)) -> User:
    """Requires the user to be an admin (backward compat: checks both is_admin and role)"""
    is_admin = getattr(current_user, 'is_admin', False)
    role = getattr(current_user, 'role', 'member')
    if not is_admin and role not in ('super_admin', 'org_admin'):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user


def get_super_admin_user(current_user: User = Depends(get_current_user)) -> User:
    """Requires the user to have super_admin role"""
    role = getattr(current_user, 'role', 'member')
    if role != 'super_admin':
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super admin access required",
        )
    return current_user


def get_org_admin_user(current_user: User = Depends(get_current_user)) -> User:
    """Requires the user to be at least an org_admin"""
    role = getattr(current_user, 'role', 'member')
    if role not in ('org_admin', 'super_admin'):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organization admin access required",
        )
    return current_user
