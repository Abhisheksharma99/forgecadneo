"""
Admin panel schemas
"""
from pydantic import BaseModel, EmailStr, Field, validator
from typing import Optional, List
from datetime import datetime
import uuid


class AdminUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    full_name: Optional[str]
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    is_active: bool
    is_verified: bool
    is_admin: bool
    role: str = "member"
    must_change_password: bool = False
    locked_until: Optional[datetime] = None
    subscription_tier: str
    created_at: datetime
    last_login: Optional[datetime]
    total_credits: int = 0
    used_credits: int = 0
    remaining_credits: int = 0
    org_name: Optional[str] = None

    class Config:
        from_attributes = True


class AdminCreateUserRequest(BaseModel):
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=50)
    full_name: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    role: str = Field("member", pattern="^(member|org_admin)$")
    subscription_tier: str = Field("free", pattern="^(free|pro|enterprise)$")
    initial_credits: Optional[int] = Field(None, ge=0, le=100000)
    org_id: Optional[uuid.UUID] = None
    org_role: str = Field("member", pattern="^(org_admin|member)$")
    send_email: bool = True

    @validator('username')
    def username_alphanumeric(cls, v):
        assert v.replace('_', '').replace('-', '').isalnum(), 'Username must be alphanumeric (with _ or - allowed)'
        return v


class AdminCreateUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    temp_password: str
    must_change_password: bool = True
    message: str


class AdminEditUserRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    username: Optional[str] = Field(None, min_length=3, max_length=50)
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    subscription_tier: Optional[str] = Field(None, pattern="^(free|pro|enterprise)$")
    role: Optional[str] = Field(None, pattern="^(member|org_admin|super_admin)$")


class AdminResetPasswordRequest(BaseModel):
    send_email: bool = True


class AdminResetPasswordResponse(BaseModel):
    temp_password: str
    message: str


class UpdateTierRequest(BaseModel):
    tier: str = Field(..., pattern="^(free|pro|enterprise)$")


class ToggleStatusRequest(BaseModel):
    is_active: bool


class ToggleAdminRequest(BaseModel):
    is_admin: bool


class AdminStatsResponse(BaseModel):
    total_users: int
    verified_users: int
    active_users: int
    total_credits_granted: int
    total_credits_used: int
    tier_breakdown: dict
    total_organizations: int = 0
