"""
Payment models for Cashfree integration
"""
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class Subscription(Base):
    __tablename__ = "forgecad_subscriptions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), unique=True, nullable=False, index=True)
    plan_type = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, default='pending')
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(3), default='INR')
    cashfree_subscription_id = Column(String(255), nullable=True)
    current_period_start = Column(DateTime(timezone=True))
    current_period_end = Column(DateTime(timezone=True))
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    cancel_reason = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PaymentOrder(Base):
    __tablename__ = "forgecad_payment_orders"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), nullable=False, index=True)
    subscription_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_subscriptions.id', ondelete='SET NULL'), nullable=True)
    order_id = Column(String(255), unique=True, nullable=False)
    cashfree_order_id = Column(String(255), nullable=True)
    payment_session_id = Column(String(500), nullable=True)
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(3), default='INR')
    status = Column(String(30), nullable=False, default='CREATED')
    plan_type = Column(String(20), nullable=False)
    cf_payment_id = Column(String(255), nullable=True)
    payment_method = Column(String(100), nullable=True)
    failure_reason = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PaymentWebhook(Base):
    __tablename__ = "forgecad_payment_webhooks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_type = Column(String(100), nullable=False)
    order_id = Column(String(255), nullable=True, index=True)
    cf_payment_id = Column(String(255), nullable=True)
    payload = Column(JSONB, nullable=False)
    processed = Column(Boolean, default=False)
    error_message = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
