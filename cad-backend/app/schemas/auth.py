"""
Authentication request/response schemas
"""
import re
from pydantic import BaseModel, EmailStr, Field, validator
from typing import Optional
from datetime import datetime
import uuid


def _validate_password_strength(password: str) -> str:
    """Reject weak passwords: 8+ characters and at least 2 of the 4 character classes."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters")
    character_classes = sum([
        bool(re.search(r'[A-Z]', password)),
        bool(re.search(r'[a-z]', password)),
        bool(re.search(r'\d', password)),
        bool(re.search(r'[!@#$%^&*()_+\-=\[\]{}|;:,.<>?/~`]', password)),
    ])
    if character_classes < 2:
        raise ValueError(
            "Password is too weak — include at least two of the following: "
            "uppercase letters, lowercase letters, numbers, special characters"
        )
    return password


class UserRegister(BaseModel):
    """User registration request"""
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=50)
    password: str = Field(..., min_length=8)
    full_name: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None

    @validator('username')
    def username_alphanumeric(cls, v):
        assert v.replace('_', '').replace('-', '').isalnum(), 'Username must be alphanumeric (with _ or - allowed)'
        return v

    @validator('password')
    def password_strong(cls, v):
        return _validate_password_strength(v)


class UserLogin(BaseModel):
    """User login request"""
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    """Token response after login"""
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int  # seconds
    must_change_password: bool = False


class TokenRefresh(BaseModel):
    """Refresh token request"""
    refresh_token: str


class OrgInfo(BaseModel):
    """Organization info included in user response"""
    id: uuid.UUID
    name: str
    slug: str
    role_in_org: str

    class Config:
        from_attributes = True


class UserResponse(BaseModel):
    """User data response"""
    id: uuid.UUID
    email: str
    username: str
    full_name: Optional[str]
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    is_active: bool
    is_verified: bool
    is_admin: bool = False
    role: str = "member"
    must_change_password: bool = False
    subscription_tier: str
    created_at: datetime
    last_login: Optional[datetime]
    org: Optional[OrgInfo] = None

    class Config:
        from_attributes = True


class UpdateProfileRequest(BaseModel):
    """User self-service profile update"""
    full_name: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None


class PasswordChange(BaseModel):
    """Password change request"""
    current_password: str
    new_password: str = Field(..., min_length=8)

    @validator('new_password')
    def new_password_strong(cls, v):
        return _validate_password_strength(v)


class PasswordReset(BaseModel):
    """Password reset request"""
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    """Password reset confirmation via JWT token"""
    token: str
    new_password: str = Field(..., min_length=8)

    @validator('new_password')
    def new_password_strong(cls, v):
        return _validate_password_strength(v)


class PasswordResetCodeConfirm(BaseModel):
    """Password reset confirmation via 6-digit code"""
    email: EmailStr
    code: str
    new_password: str = Field(..., min_length=8)

    @validator('new_password')
    def new_password_strong(cls, v):
        return _validate_password_strength(v)
