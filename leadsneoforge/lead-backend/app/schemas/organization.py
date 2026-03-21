"""
Organization schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
import uuid


class CreateOrgRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    slug: str = Field(..., min_length=2, max_length=100, pattern="^[a-z0-9-]+$")
    max_seats: int = Field(5, ge=1, le=1000)
    allowed_countries: Optional[List[str]] = None
    can_admin_create_users: bool = False
    can_admin_make_admins: bool = False
    allowed_features: Optional[List[str]] = None
    initial_credits: int = Field(3, ge=0)


class UpdateOrgRequest(BaseModel):
    name: Optional[str] = None
    max_seats: Optional[int] = Field(None, ge=1, le=1000)
    allowed_countries: Optional[List[str]] = None
    is_active: Optional[bool] = None
    can_admin_create_users: Optional[bool] = None
    can_admin_make_admins: Optional[bool] = None
    allowed_features: Optional[List[str]] = None
    initial_credits: Optional[int] = Field(None, ge=0)


class OrgResponse(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    is_active: bool
    max_seats: int
    allowed_countries: Optional[List[str]] = None
    can_admin_create_users: bool = False
    can_admin_make_admins: bool = False
    allowed_features: Optional[List[str]] = None
    initial_credits: int = 3
    total_credits: int
    used_credits: int
    remaining_credits: int = 0
    member_count: int = 0
    created_at: datetime

    class Config:
        from_attributes = True


class OrgMemberResponse(BaseModel):
    user_id: uuid.UUID
    email: str
    username: str
    full_name: Optional[str] = None
    role: str
    joined_at: datetime

    class Config:
        from_attributes = True


class AddMemberRequest(BaseModel):
    user_id: uuid.UUID
    role: str = Field("member", pattern="^(org_admin|member)$")


class ChangeMemberRoleRequest(BaseModel):
    role: str = Field(..., pattern="^(org_admin|member)$")


class CreateInviteRequest(BaseModel):
    email: str
    role: str = Field("member", pattern="^(org_admin|member)$")


class OrgInviteResponse(BaseModel):
    id: uuid.UUID
    email: str
    role: str
    accepted: bool
    expires_at: datetime
    created_at: datetime

    class Config:
        from_attributes = True


class AcceptInviteRequest(BaseModel):
    token: str


class GrantOrgCreditsRequest(BaseModel):
    amount: int = Field(..., gt=0, le=100000)
    description: Optional[str] = None


class OrgCreditUsageResponse(BaseModel):
    user_id: uuid.UUID
    username: str
    email: str
    credits_used: int

    class Config:
        from_attributes = True


class OrgCreateUserRequest(BaseModel):
    """Create a user within an organization (org_admin action)."""
    email: str
    username: str = Field(..., min_length=3, max_length=50)
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str = Field("member", pattern="^(org_admin|member)$")
    send_email: bool = True


class OrgCreateUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    temp_password: str
    must_change_password: bool = True
    message: str
