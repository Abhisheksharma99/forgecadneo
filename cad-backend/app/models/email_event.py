"""
Email event tracking model for retention email deduplication and analytics.

Tracks every automated email sent, with A/B variant info, for measuring
open rates, click-throughs, and conversion attribution.
"""
from sqlalchemy import Column, String, DateTime, ForeignKey, Index
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class EmailEvent(Base):
    """
    Tracks every retention/lifecycle email sent to a user.
    Used for:
      - Deduplication (don't send the same email type twice)
      - A/B testing analytics (which variant performs better)
      - Conversion attribution (did the email lead to an upgrade?)
      - Unsubscribe tracking

    Note: Open/click tracking requires Brevo webhook integration
    (configured via Brevo dashboard > Settings > Webhooks).
    """
    __tablename__ = "forgecad_email_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Email classification
    email_type = Column(String(50), nullable=False)  # welcome, first_generation, credits_remaining, credits_exhausted, feedback_request
    ab_variant = Column(String(1), nullable=False)    # A or B

    # Delivery status
    status = Column(String(20), nullable=False, default="sent")  # sent, delivered, opened, clicked, bounced, complained
    subject = Column(String(500))
    recipient_email = Column(String(255), nullable=False)

    # Brevo tracking (populated via webhook callbacks)
    brevo_message_id = Column(String(255))

    # Conversion tracking
    # If user performs a target action (upgrade, generation, login) within
    # the attribution window after receiving this email, mark it here.
    converted = Column(String(50))  # null, 'generation', 'upgrade', 'login'
    converted_at = Column(DateTime(timezone=True))

    # Timestamps
    sent_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        # Ensure we never send the same email type to the same user twice
        Index("ix_email_events_dedup", "user_id", "email_type", unique=True),
        # For analytics queries
        Index("ix_email_events_type_variant", "email_type", "ab_variant"),
    )


class EmailUnsubscribe(Base):
    """
    Tracks users who have unsubscribed from retention/marketing emails.
    Transactional emails (verification, password reset) are NOT affected.
    """
    __tablename__ = "forgecad_email_unsubscribes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    email = Column(String(255), nullable=False, unique=True, index=True)
    reason = Column(String(500))  # Optional: user-provided reason
    unsubscribed_at = Column(DateTime(timezone=True), server_default=func.now())
