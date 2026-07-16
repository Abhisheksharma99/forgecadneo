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
    total_sessions: int = 0
    unresolved_errors: int = 0


class AdminPaymentOverviewResponse(BaseModel):
    total_orders: int = 0
    created_orders: int = 0
    paid_orders: int = 0
    failed_orders: int = 0
    pending_orders: int = 0
    total_paid_amount_paise: int = 0
    total_paid_amount_display: str = "INR 0.00"
    active_subscriptions: int = 0
    cancelled_subscriptions: int = 0
    total_webhooks: int = 0
    processed_webhooks: int = 0
    failed_webhooks: int = 0
    cashfree_env: str = "TEST"
    gateway_configured: bool = False
    admin_payment_probe_enabled: bool = True
    admin_payment_probe_amount_paise: int = 100


class AdminPaymentOrderResponse(BaseModel):
    id: uuid.UUID
    order_id: str
    cashfree_order_id: Optional[str] = None
    payment_session_id: Optional[str] = None
    user_id: uuid.UUID
    user_email: Optional[str] = None
    username: Optional[str] = None
    subscription_id: Optional[uuid.UUID] = None
    amount_paise: int
    amount_display: str
    currency: str
    status: str
    plan_type: str
    cf_payment_id: Optional[str] = None
    payment_method: Optional[str] = None
    failure_reason: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminSubscriptionResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_email: Optional[str] = None
    username: Optional[str] = None
    plan_type: str
    status: str
    amount_paise: int
    amount_display: str
    currency: str
    current_period_start: Optional[datetime] = None
    current_period_end: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    cancel_reason: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminPaymentWebhookResponse(BaseModel):
    id: uuid.UUID
    event_type: str
    order_id: Optional[str] = None
    cf_payment_id: Optional[str] = None
    processed: bool = False
    error_message: Optional[str] = None
    payload: dict
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminCreateTestPaymentRequest(BaseModel):
    plan_type: str = Field(..., pattern="^(pro|enterprise)$")
    user_id: Optional[uuid.UUID] = None
    email: Optional[EmailStr] = None


# ─── Session Browser Schemas ─────────────────────────────────────────

class AdminSessionSummary(BaseModel):
    id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    username: Optional[str] = None
    user_email: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    workflow_mode: Optional[str] = None
    model_used: Optional[str] = None
    has_drawing: bool = False
    code_length: int = 0
    chat_message_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminSessionDetail(BaseModel):
    id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    username: Optional[str] = None
    user_email: Optional[str] = None
    scad_code: Optional[str] = None
    parameters: Optional[list] = None
    chat_history: Optional[list] = None
    name: Optional[str] = None
    description: Optional[str] = None
    drawing_path: Optional[str] = None
    workflow_mode: Optional[str] = None
    workflow_step: Optional[str] = None
    model_used: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ─── Error Log Schemas ───────────────────────────────────────────────

class AdminErrorLogResponse(BaseModel):
    id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    username: Optional[str] = None
    severity: str
    error_type: str
    source: str
    message: str
    traceback: Optional[str] = None
    request_path: Optional[str] = None
    request_method: Optional[str] = None
    session_id: Optional[str] = None
    model_used: Optional[str] = None
    details: Optional[dict] = None
    resolved: int = 0
    resolved_at: Optional[datetime] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminErrorStatsResponse(BaseModel):
    total_errors_24h: int = 0
    total_errors_7d: int = 0
    total_errors_all: int = 0
    unresolved_count: int = 0
    by_severity: dict = {}
    by_error_type: dict = {}


class ResolveErrorRequest(BaseModel):
    resolved: int = Field(..., ge=0, le=2)  # 0=open, 1=resolved, 2=ignored
