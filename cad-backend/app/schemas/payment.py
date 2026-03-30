"""
Payment and subscription schemas
"""
from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class CreateOrderRequest(BaseModel):
    """Request to create a new payment order"""
    plan_type: str  # 'pro' or 'enterprise'


class CreateOrderResponse(BaseModel):
    """Response after creating a payment order"""
    order_id: str
    payment_session_id: str
    order_amount: float
    order_currency: str
    plan_type: str


class PaymentVerifyRequest(BaseModel):
    """Request to verify a completed payment"""
    order_id: str


class PaymentVerifyResponse(BaseModel):
    """Response after payment verification"""
    status: str
    plan_type: str
    message: str


class SubscriptionResponse(BaseModel):
    """Active subscription details"""
    id: str
    plan_type: str
    status: str
    amount_display: str
    current_period_start: Optional[datetime]
    current_period_end: Optional[datetime]
    cancelled_at: Optional[datetime]
    cancel_reason: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class CancelSubscriptionRequest(BaseModel):
    """Request to cancel an active subscription"""
    reason: Optional[str] = None


class PaymentHistoryResponse(BaseModel):
    """Single payment history entry"""
    id: str
    order_id: str
    amount_display: str
    status: str
    plan_type: str
    payment_method: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class PlanInfo(BaseModel):
    """Details for a single subscription plan"""
    name: str
    plan_type: str
    price_monthly_inr: int  # in paise
    price_display: str
    credits: int
    free_refinements: int  # -1 = unlimited
    features: list[str]
    highlighted: bool = False


class PlansResponse(BaseModel):
    """Available subscription plans"""
    plans: list[PlanInfo]
