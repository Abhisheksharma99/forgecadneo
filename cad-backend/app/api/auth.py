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
from app.models.login_attempt import LoginAttempt
from app.schemas.auth import (
    UserRegister,
    UserLogin,
    TokenResponse,
    TokenRefresh,
    UserResponse,
    UpdateProfileRequest,
    PasswordChange,
    PasswordReset,
    PasswordResetConfirm,
    PasswordResetCodeConfirm,
)
from app.services.email_service import (
    create_verification_token, send_verification_email, decode_verification_token,
    generate_verification_code, create_password_reset_token, decode_password_reset_token,
    send_password_reset_email, send_admin_new_registration_email,
)
from app.services.activity_service import log_activity
from app.middleware.rate_limit import limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def register(request: Request, user_data: UserRegister, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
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
        phone=user_data.phone,
        company=user_data.company,
        job_title=user_data.job_title,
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

    # In development mode, auto-verify new users immediately
    if settings.ENVIRONMENT == "development":
        logger.info(f"[dev-mode] Auto-verifying new user {new_user.email} (ENVIRONMENT=development)")
        new_user.is_verified = True
        db.commit()
    else:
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

    # Notify admin of new registration
    try:
        total_users = db.query(User).count()
        background_tasks.add_task(
            send_admin_new_registration_email,
            user_email=new_user.email,
            username=new_user.username,
            full_name=new_user.full_name,
            company=getattr(new_user, 'company', None),
            job_title=getattr(new_user, 'job_title', None),
            registration_time=new_user.created_at.isoformat() if new_user.created_at else datetime.now(timezone.utc).isoformat(),
            total_user_count=total_users,
        )
    except Exception as e:
        logger.error(f"Failed to queue admin notification for new registration {new_user.email}: {e}")

    return new_user


@router.post("/login", response_model=TokenResponse)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def login(request: Request, credentials: UserLogin, response: Response, db: Session = Depends(get_db)):
    """
    Login with email and password

    Returns access token and refresh token.
    Also sets HTTP-only cookies for secure token storage.
    Includes account lockout after too many failed attempts.
    """
    client_ip = request.client.host if request.client else None

    # Find user by email
    user = db.query(User).filter(User.email == credentials.email).first()

    # Check account lockout
    if user and user.locked_until and user.locked_until > datetime.now(timezone.utc):
        remaining = int((user.locked_until - datetime.now(timezone.utc)).total_seconds() / 60) + 1
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Account locked due to too many failed attempts. Try again in {remaining} minutes.",
        )

    if not user or not verify_password(credentials.password, user.password_hash):
        # Record failed attempt
        db.add(LoginAttempt(email=credentials.email, ip_address=client_ip, success=False))

        if user:
            user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
            if user.failed_login_attempts >= settings.ACCOUNT_LOCKOUT_THRESHOLD:
                user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCOUNT_LOCKOUT_DURATION_MINUTES)
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_423_LOCKED,
                    detail=f"Account locked due to too many failed attempts. Try again in {settings.ACCOUNT_LOCKOUT_DURATION_MINUTES} minutes.",
                )
        db.commit()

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

    # Reset lockout on successful login
    user.failed_login_attempts = 0
    user.locked_until = None

    # Record successful attempt
    db.add(LoginAttempt(email=credentials.email, ip_address=client_ip, success=True))

    if not user.is_verified:
        # In development mode, auto-verify the user instead of blocking login
        if settings.ENVIRONMENT == "development":
            logger.info(f"[dev-mode] Auto-verifying user {user.email} (ENVIRONMENT=development)")
            user.is_verified = True
            db.commit()
        else:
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
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "must_change_password": getattr(user, 'must_change_password', False) or False,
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
    clear_auth_cookies(response, request=request)

    # Log logout activity
    log_activity(db, current_user.id, "logout", "user", current_user.id, request=request)

    return {"message": "Successfully logged out"}


@router.post("/logout-all")
def logout_all(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke ALL refresh tokens for the current user (logout from all devices)."""
    db.query(RefreshToken).filter(
        RefreshToken.user_id == current_user.id,
        RefreshToken.revoked == False,
    ).update({"revoked": True})
    db.commit()
    log_activity(db, current_user.id, "logout_all", "user", current_user.id)
    return {"message": "Logged out from all devices"}


@router.get("/me", response_model=UserResponse)
def get_current_user_info(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Get current authenticated user information, enriched with org data.
    """
    from app.models.organization import OrganizationMember, Organization
    from app.schemas.auth import OrgInfo

    # Check if user belongs to an organization
    membership = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == current_user.id
    ).first()

    org_info = None
    if membership:
        org = db.query(Organization).filter(Organization.id == membership.org_id).first()
        if org:
            org_info = OrgInfo(
                id=org.id,
                name=org.name,
                slug=org.slug,
                role_in_org=membership.role,
            )

    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        username=current_user.username,
        full_name=current_user.full_name,
        phone=getattr(current_user, 'phone', None),
        company=getattr(current_user, 'company', None),
        job_title=getattr(current_user, 'job_title', None),
        is_active=current_user.is_active,
        is_verified=current_user.is_verified,
        is_admin=getattr(current_user, 'is_admin', False),
        role=getattr(current_user, 'role', 'member'),
        must_change_password=getattr(current_user, 'must_change_password', False) or False,
        subscription_tier=current_user.subscription_tier,
        created_at=current_user.created_at,
        last_login=current_user.last_login,
        org=org_info,
    )


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    body: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update current user's profile (self-service)."""
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(current_user, k, v)
    db.commit()
    db.refresh(current_user)

    # Re-build response with org info
    from app.models.organization import OrganizationMember, Organization
    from app.schemas.auth import OrgInfo

    membership = db.query(OrganizationMember).filter(
        OrganizationMember.user_id == current_user.id
    ).first()
    org_info = None
    if membership:
        org = db.query(Organization).filter(Organization.id == membership.org_id).first()
        if org:
            org_info = OrgInfo(id=org.id, name=org.name, slug=org.slug, role_in_org=membership.role)

    log_activity(db, current_user.id, "update_profile", "user", current_user.id, changes)

    return UserResponse(
        id=current_user.id, email=current_user.email, username=current_user.username,
        full_name=current_user.full_name, phone=getattr(current_user, 'phone', None),
        company=getattr(current_user, 'company', None), job_title=getattr(current_user, 'job_title', None),
        is_active=current_user.is_active, is_verified=current_user.is_verified,
        is_admin=getattr(current_user, 'is_admin', False), role=getattr(current_user, 'role', 'member'),
        must_change_password=getattr(current_user, 'must_change_password', False) or False,
        subscription_tier=current_user.subscription_tier, created_at=current_user.created_at,
        last_login=current_user.last_login, org=org_info,
    )


@router.delete("/account")
def delete_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Soft-delete current user's account. Cannot delete super_admin accounts."""
    if getattr(current_user, 'role', 'member') == 'super_admin':
        raise HTTPException(status_code=400, detail="Super admin accounts cannot be self-deleted")

    current_user.is_active = False
    db.commit()

    # Revoke all refresh tokens
    db.query(RefreshToken).filter(
        RefreshToken.user_id == current_user.id,
        RefreshToken.revoked == False,
    ).update({"revoked": True})
    db.commit()

    log_activity(db, current_user.id, "delete_account", "user", current_user.id)
    return {"message": "Account deleted successfully"}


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

    # Update password and clear force-change flag
    current_user.password_hash = hash_password(password_data.new_password)
    if getattr(current_user, 'must_change_password', False):
        current_user.must_change_password = False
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

    # Send welcome retention email (non-blocking)
    try:
        from app.services.retention_email_service import send_welcome_email
        await send_welcome_email(user, db)
    except Exception as e:
        logger.warning(f"Failed to send welcome retention email to {user.email}: {e}")

    return {"message": "Email verified successfully. You can now log in."}


class VerifyCodeRequest(BaseModel):
    email: EmailStr
    code: str


@router.post("/verify-code")
@limiter.limit(settings.RATE_LIMIT_AUTH)
def verify_code(request: Request, body: VerifyCodeRequest, db: Session = Depends(get_db)):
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

    # Send welcome retention email (non-blocking)
    try:
        from app.services.retention_email_service import send_welcome_email
        import asyncio
        loop = asyncio.get_event_loop()
        loop.create_task(send_welcome_email(user, db))
    except Exception as e:
        logger.warning(f"Failed to queue welcome retention email for {user.email}: {e}")

    return {"message": "Email verified successfully. You can now log in."}


class ResendVerificationRequest(BaseModel):
    email: EmailStr


@router.post("/resend-verification")
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def resend_verification(request: Request, body: ResendVerificationRequest, db: Session = Depends(get_db)):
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


# ─── Password Reset Flow ──────────────────────────────────────────────

async def _send_reset_email_monitored(email: str, username: str, reset_token: str, code: str, frontend_url: Optional[str]) -> None:
    """Send the reset email and surface failures in the admin error log.

    Email delivery failures (bad API key, exhausted Brevo quota, network) are
    otherwise invisible: the endpoint already returned success to the user.
    """
    ok = await send_password_reset_email(email, username, reset_token, code, frontend_url)
    if not ok:
        try:
            from app.services.error_service import log_error
            log_error(
                error_type="email_send_failed",
                message=f"Password reset email failed to send to {email} (check Brevo key/quota)",
                source="auth.forgot_password",
                severity="critical",
            )
        except Exception:
            logger.exception("Failed to record reset-email failure")


@router.post("/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(request: Request, body: PasswordReset, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Request a password reset email. Always returns success to prevent email enumeration."""
    if not settings.BREVO_API_KEY:
        # No email service configured — a generic "email sent" would be a lie.
        # This reveals nothing about account existence.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is temporarily unavailable. Please try again later or contact support.",
        )

    user = db.query(User).filter(User.email == body.email).first()
    if user and user.is_active:
        # Generate 6-digit code and JWT token
        code = generate_verification_code()
        user.password_reset_token = hashlib.sha256(code.encode()).hexdigest()
        user.password_reset_expires = datetime.now(timezone.utc) + timedelta(hours=1)
        db.commit()

        reset_token = create_password_reset_token(str(user.id))

        origin = request.headers.get("origin") or request.headers.get("referer")
        frontend_url = origin.rstrip("/") if origin else None

        background_tasks.add_task(_send_reset_email_monitored, user.email, user.username, reset_token, code, frontend_url)

    return {"message": "If an account with that email exists, a password reset email has been sent."}


@router.post("/reset-password")
@limiter.limit("5/minute")
def reset_password(request: Request, body: PasswordResetConfirm, db: Session = Depends(get_db)):
    """Reset password using the JWT token from the reset email."""
    try:
        payload = decode_password_reset_token(body.token)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset link.")

    user_id = payload.get("sub")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset link.")

    # Update password
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    user.password_reset_token = None
    user.password_reset_expires = None
    db.commit()

    # Revoke all refresh tokens
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked == False,
    ).update({"revoked": True})
    db.commit()

    log_activity(db, user.id, "reset_password", "user", user.id, {"method": "token"})

    return {"message": "Password reset successfully. You can now log in with your new password."}


@router.post("/reset-password-code")
@limiter.limit("5/minute")
def reset_password_code(request: Request, body: PasswordResetCodeConfirm, db: Session = Depends(get_db)):
    """Reset password using the 6-digit code from the reset email."""
    user = db.query(User).filter(User.email == body.email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid email or code.")

    if not user.password_reset_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No password reset was requested.")

    if user.password_reset_expires and user.password_reset_expires < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset code has expired. Please request a new one.")

    # Verify code (stored as SHA-256 hash)
    code_hash = hashlib.sha256(body.code.strip().encode()).hexdigest()
    if user.password_reset_token != code_hash:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset code.")

    # Update password
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    user.password_reset_token = None
    user.password_reset_expires = None
    db.commit()

    # Revoke all refresh tokens
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id,
        RefreshToken.revoked == False,
    ).update({"revoked": True})
    db.commit()

    log_activity(db, user.id, "reset_password", "user", user.id, {"method": "code"})

    return {"message": "Password reset successfully. You can now log in with your new password."}


# ============================================================================
# BYOK — bring your own OpenRouter key
# ============================================================================

class ByokRequest(BaseModel):
    api_key: str


def _validate_openrouter_key(api_key: str) -> None:
    """Probe the configured OpenRouter-compatible gateway with the key.
    Raises HTTPException on a definitively invalid key or unreachable gateway."""
    import httpx
    from app.ai.multi_model_client import OPENROUTER_BASE_URL

    try:
        resp = httpx.get(
            f"{OPENROUTER_BASE_URL}/key",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach OpenRouter to verify the key. Please try again.",
        )
    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OpenRouter rejected this API key. Check it at https://openrouter.ai/keys",
        )
    # Any other status (200, or a gateway without /key) — accept; chat calls
    # will surface problems with a clear error.


@router.get("/byok")
async def get_byok_status(current_user: User = Depends(get_current_user)):
    """Whether the user has a BYOK OpenRouter key on file (never returns the key)."""
    from app.dependencies.credits import user_has_byok

    return {
        "active": user_has_byok(current_user),
        "last4": current_user.openrouter_key_last4,
    }


@router.put("/byok")
@limiter.limit("10/minute")
async def set_byok_key(
    request: Request,
    body: ByokRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Store the user's own OpenRouter API key (encrypted at rest).

    While active: all their generations bill their OpenRouter account, every
    model is unlocked, and app credits are not consumed.
    """
    from app.core.crypto import encrypt_secret

    api_key = body.api_key.strip()
    if not api_key.startswith("sk-or-") or len(api_key) < 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That doesn't look like an OpenRouter API key (should start with sk-or-).",
        )

    _validate_openrouter_key(api_key)

    current_user.openrouter_key_encrypted = encrypt_secret(api_key)
    current_user.openrouter_key_last4 = api_key[-4:]
    db.commit()

    log_activity(db, current_user.id, "byok_key_set", "user", current_user.id, {"last4": api_key[-4:]})
    return {"active": True, "last4": api_key[-4:]}


@router.delete("/byok")
async def remove_byok_key(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove the stored BYOK key; billing reverts to app credits/tier."""
    current_user.openrouter_key_encrypted = None
    current_user.openrouter_key_last4 = None
    db.commit()

    log_activity(db, current_user.id, "byok_key_removed", "user", current_user.id, {})
    return {"active": False, "last4": None}
