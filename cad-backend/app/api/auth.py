"""
Authentication API endpoints
"""
import logging
from fastapi import APIRouter, Depends, HTTPException, status, Request, Response, Query, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime, timedelta, timezone
import hashlib

from app.core.database import get_db
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    set_auth_cookies,
    clear_auth_cookies,
    REFRESH_TOKEN_COOKIE
)
from app.core.config import settings
from app.models.user import User, RefreshToken
from app.schemas.auth import (
    UserRegister,
    UserLogin,
    TokenResponse,
    TokenRefresh,
    UserResponse,
    PasswordChange
)
from app.services.email_service import create_verification_token, send_verification_email, decode_verification_token, generate_verification_code
from app.services.activity_service import log_activity

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(user_data: UserRegister, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    """
    Register a new user and send verification email.
    """
    # Check if email already exists
    existing_user = db.query(User).filter(User.email == user_data.email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    # Check if username already exists
    existing_username = db.query(User).filter(User.username == user_data.username).first()
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already taken"
        )

    # Create new user
    new_user = User(
        email=user_data.email,
        username=user_data.username,
        password_hash=hash_password(user_data.password),
        full_name=user_data.full_name,
        is_active=True,
        is_verified=False
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Log registration activity
    log_activity(db, new_user.id, "register", "user", new_user.id, {"email": new_user.email}, request)

    # Initialize credits for the new user
    try:
        from app.services.credit_service import initialize_user_credits
        initialize_user_credits(db, new_user.id)
    except Exception as e:
        logger.error(f"Failed to initialize credits for user {new_user.id}: {e}")

    # Generate verification code and store it
    try:
        code = generate_verification_code()
        new_user.verification_code = code
        new_user.verification_code_expires = datetime.now(timezone.utc) + timedelta(hours=settings.VERIFICATION_TOKEN_EXPIRE_HOURS)
        db.commit()

        token = create_verification_token(str(new_user.id))

        # Derive frontend URL from request origin
        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None

        background_tasks.add_task(send_verification_email, new_user.email, new_user.username, token, code, frontend_url)
    except Exception as e:
        logger.error(f"Failed to queue verification email for {new_user.email}: {e}")

    return new_user


@router.post("/login", response_model=TokenResponse)
async def login(credentials: UserLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    """
    Login with email and password

    Returns access token and refresh token.
    Also sets HTTP-only cookies for secure token storage.
    """
    # Find user by email
    user = db.query(User).filter(User.email == credentials.email).first()

    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive"
        )

    if not user.is_verified:
        # Auto-generate a fresh verification code + send email so user can verify immediately
        try:
            code = generate_verification_code()
            user.verification_code = code
            user.verification_code_expires = datetime.now(timezone.utc) + timedelta(hours=settings.VERIFICATION_TOKEN_EXPIRE_HOURS)
            db.commit()

            token = create_verification_token(str(user.id))
            origin = request.headers.get("origin") or request.headers.get("referer")
            frontend_url = origin.rstrip("/") if origin else None
            await send_verification_email(user.email, user.username, token, code, frontend_url)
        except Exception as e:
            logger.error(f"Failed to send verification email on login attempt: {e}")

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "EMAIL_NOT_VERIFIED", "message": "Email not verified. We've sent a new verification email with a code.", "email": user.email}
        )

    # Update last login
    user.last_login = datetime.now(timezone.utc)
    db.commit()

    # Create tokens
    access_token = create_access_token(data={"sub": str(user.id)})
    refresh_token = create_refresh_token(data={"sub": str(user.id)})

    # Store refresh token hash in database
    token_hash = hashlib.sha256(refresh_token.encode()).hexdigest()
    refresh_token_entry = RefreshToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    )
    db.add(refresh_token_entry)
    db.commit()

    # Set HTTP-only cookies (secure storage)
    set_auth_cookies(response, access_token, refresh_token)

    # Log login activity
    log_activity(db, user.id, "login", "user", user.id, request=request)

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    }


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(
    request: Request,
    response: Response,
    token_data: Optional[TokenRefresh] = None,
    db: Session = Depends(get_db)
):
    """
    Refresh access token using refresh token.

    Accepts refresh token from:
    1. HTTP-only cookie (preferred for web clients)
    2. Request body (for API clients)

    Returns new access token and refresh token.
    Also sets HTTP-only cookies for secure token storage.
    """
    try:
        # Get refresh token from cookie or body
        refresh_token_value = request.cookies.get(REFRESH_TOKEN_COOKIE)
        if not refresh_token_value and token_data:
            refresh_token_value = token_data.refresh_token

        if not refresh_token_value:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="No refresh token provided"
            )

        # Decode refresh token
        payload = decode_token(refresh_token_value)

        # Verify token type
        if payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type"
            )

        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token payload"
            )

        # Check if refresh token exists and is not revoked
        token_hash = hashlib.sha256(refresh_token_value.encode()).hexdigest()
        stored_token = db.query(RefreshToken).filter(
            RefreshToken.token_hash == token_hash,
            RefreshToken.revoked == False
        ).first()

        if not stored_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or revoked refresh token"
            )

        # Check if token is expired
        if stored_token.expires_at < datetime.now(timezone.utc):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token expired"
            )

        # Get user
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive"
            )

        # Revoke old refresh token
        stored_token.revoked = True

        # Create new tokens
        new_access_token = create_access_token(data={"sub": str(user.id)})
        new_refresh_token = create_refresh_token(data={"sub": str(user.id)})

        # Store new refresh token
        new_token_hash = hashlib.sha256(new_refresh_token.encode()).hexdigest()
        new_refresh_token_entry = RefreshToken(
            user_id=user.id,
            token_hash=new_token_hash,
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
        )
        db.add(new_refresh_token_entry)
        db.commit()

        # Set HTTP-only cookies (secure storage)
        set_auth_cookies(response, new_access_token, new_refresh_token)

        return {
            "access_token": new_access_token,
            "refresh_token": new_refresh_token,
            "token_type": "bearer",
            "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Token refresh error: {type(e).__name__}: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not refresh token"
        )


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    token_data: Optional[TokenRefresh] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Logout user by revoking refresh token and clearing cookies.
    """
    # Get refresh token from cookie or body
    refresh_token_value = request.cookies.get(REFRESH_TOKEN_COOKIE)
    if not refresh_token_value and token_data:
        refresh_token_value = token_data.refresh_token

    if refresh_token_value:
        token_hash = hashlib.sha256(refresh_token_value.encode()).hexdigest()

        # Revoke the refresh token
        stored_token = db.query(RefreshToken).filter(
            RefreshToken.token_hash == token_hash,
            RefreshToken.user_id == current_user.id
        ).first()

        if stored_token:
            stored_token.revoked = True
            db.commit()

    # Clear HTTP-only cookies
    clear_auth_cookies(response)

    # Log logout activity
    log_activity(db, current_user.id, "logout", "user", current_user.id, request=request)

    return {"message": "Successfully logged out"}


@router.get("/me", response_model=UserResponse)
def get_current_user_info(current_user: User = Depends(get_current_user)):
    """
    Get current authenticated user information
    """
    return current_user


@router.post("/change-password")
def change_password(
    password_data: PasswordChange,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Change password for current user
    """
    # Verify current password
    if not verify_password(password_data.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect current password"
        )

    # Update password
    current_user.password_hash = hash_password(password_data.new_password)
    db.commit()

    return {"message": "Password changed successfully"}


@router.get("/verify-email")
async def verify_email(token: str = Query(...), db: Session = Depends(get_db)):
    """Verify email address using the token from the verification email."""
    try:
        payload = decode_verification_token(token)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification link. Please request a new one."
        )

    user_id = payload.get("sub")

    # Validate that user_id is a valid UUID before querying
    import uuid as _uuid
    try:
        _uuid.UUID(str(user_id))
    except (ValueError, AttributeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification link."
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.is_verified:
        return {"message": "Email already verified. You can log in."}

    user.is_verified = True
    user.verification_code = None
    user.verification_code_expires = None
    db.commit()

    log_activity(db, user.id, "verify_email", "user", user.id, {"method": "link"})

    return {"message": "Email verified successfully. You can now log in."}


class VerifyCodeRequest(BaseModel):
    email: EmailStr
    code: str


@router.post("/verify-code")
def verify_code(body: VerifyCodeRequest, db: Session = Depends(get_db)):
    """Verify email using the 6-digit code (for cross-device verification)."""
    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid email or code")

    if user.is_verified:
        return {"message": "Email already verified. You can log in."}

    if not user.verification_code:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No verification code found. Please click 'Resend verification email' to get a new code.")

    if user.verification_code_expires and user.verification_code_expires < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification code has expired. Please request a new one.")

    if user.verification_code != body.code.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code")

    user.is_verified = True
    user.verification_code = None
    user.verification_code_expires = None
    db.commit()

    log_activity(db, user.id, "verify_email", "user", user.id, {"method": "code"})

    return {"message": "Email verified successfully. You can now log in."}


class ResendVerificationRequest(BaseModel):
    email: EmailStr


@router.post("/resend-verification")
async def resend_verification(body: ResendVerificationRequest, request: Request, db: Session = Depends(get_db)):
    """Resend verification email. Always returns success to prevent email enumeration."""
    user = db.query(User).filter(User.email == body.email).first()
    if user and not user.is_verified:
        code = generate_verification_code()
        user.verification_code = code
        user.verification_code_expires = datetime.now(timezone.utc) + timedelta(hours=settings.VERIFICATION_TOKEN_EXPIRE_HOURS)
        db.commit()

        token = create_verification_token(str(user.id))

        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None

        await send_verification_email(user.email, user.username, token, code, frontend_url)

    return {"message": "If an account with that email exists and is unverified, a verification email has been sent."}
