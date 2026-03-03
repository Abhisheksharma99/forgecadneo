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


class GrantCreditsRequest(BaseModel):
    amount: int = Field(..., gt=0, le=10000)
    description: Optional[str] = None
