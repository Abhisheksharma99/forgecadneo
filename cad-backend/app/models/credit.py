"""
Credit models for usage tracking and billing
"""
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, Index
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class UserCredit(Base):
    __tablename__ = "forgecad_user_credits"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), unique=True, nullable=False, index=True)
    total_credits = Column(Integer, default=3, nullable=False)
    used_credits = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CreditTransaction(Base):
    __tablename__ = "forgecad_credit_transactions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), nullable=False, index=True)
    amount = Column(Integer, nullable=False)  # positive = grant, negative = usage
    transaction_type = Column(String(50), nullable=False)  # signup_bonus, generation, admin_grant
    description = Column(String(500))
    session_id = Column(String(100))  # CAD session that used the credit
    admin_user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='SET NULL'))
    org_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_organizations.id', ondelete='SET NULL'), index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    __table_args__ = (
        Index('ix_credit_tx_user_session_type', 'user_id', 'session_id', 'transaction_type'),
    )
