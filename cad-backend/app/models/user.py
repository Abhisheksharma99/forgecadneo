"""
User model
"""
from sqlalchemy import Column, String, Boolean, DateTime, BigInteger, Integer, ForeignKey, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class User(Base):
    __tablename__ = "forgecad_users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255))

    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    is_admin = Column(Boolean, default=False)

    # RBAC role: 'super_admin', 'org_admin', 'member'
    role = Column(String(20), default="member", nullable=False)

    # Account lockout
    failed_login_attempts = Column(Integer, default=0)
    locked_until = Column(DateTime(timezone=True))

    verification_code = Column(String(10))
    verification_code_expires = Column(DateTime(timezone=True))

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    last_login = Column(DateTime(timezone=True))

    # Extended profile
    phone = Column(String(20))
    company = Column(String(255))
    job_title = Column(String(255))

    # Admin-created user flow
    must_change_password = Column(Boolean, default=False)
    created_by = Column(UUID(as_uuid=True), ForeignKey("forgecad_users.id", ondelete="SET NULL"))

    # Password reset
    password_reset_token = Column(String(255))
    password_reset_expires = Column(DateTime(timezone=True))

    subscription_tier = Column(String(50), default='free')
    storage_used_bytes = Column(BigInteger, default=0)

    # BYOK: user's own OpenRouter API key (Fernet-encrypted; last4 for display).
    # When set, generations bill the user's OpenRouter account: paid models
    # unlock and app credits are not consumed.
    openrouter_key_encrypted = Column(Text)
    openrouter_key_last4 = Column(String(8))


class RefreshToken(Base):
    __tablename__ = "forgecad_refresh_tokens"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    token_hash = Column(String(255), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    revoked = Column(Boolean, default=False)
    device_info = Column(String(500))
