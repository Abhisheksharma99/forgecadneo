"""
Credit system schemas
"""
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
import uuid


class CreditBalanceResponse(BaseModel):
    total_credits: int
    used_credits: int
    remaining: int
    subscription_tier: str = "free"
    tier_label: str = "Free"
    tier_default_credits: int = 3
    free_refinements_per_session: int = 0

    class Config:
        from_attributes = True


class CreditTransactionResponse(BaseModel):
    id: uuid.UUID
    amount: int
    transaction_type: str
    description: Optional[str]
    session_id: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class RefinementInfoResponse(BaseModel):
    free_limit: int
    used: int
    remaining: int
    next_costs_credit: bool


class GrantCreditsRequest(BaseModel):
    amount: int = Field(..., gt=0, le=10000)
    description: Optional[str] = None
