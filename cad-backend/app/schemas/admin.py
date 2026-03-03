"""
Admin panel schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
import uuid


class AdminUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    full_name: Optional[str]
    is_active: bool
    is_verified: bool
    is_admin: bool
    subscription_tier: str
    created_at: datetime
    last_login: Optional[datetime]
    total_credits: int = 0
    used_credits: int = 0
    remaining_credits: int = 0

    class Config:
        from_attributes = True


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
