"""
Outreach email tracking model
"""
from sqlalchemy import Column, String, Boolean, DateTime, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class OutreachCampaign(Base):
    __tablename__ = "forgecad_outreach_campaigns"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    campaign_type = Column(String(50), nullable=False)  # feedback, credits_offer, announcement
    subject = Column(String(500), nullable=False)
    bonus_credits = Column(Integer, default=0)

    # Filters used
    target_tier = Column(String(50))       # null = all tiers
    target_verified_only = Column(Boolean, default=True)

    # Stats
    total_sent = Column(Integer, default=0)
    total_failed = Column(Integer, default=0)

    created_by = Column(UUID(as_uuid=True), ForeignKey("forgecad_users.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class OutreachLog(Base):
    __tablename__ = "forgecad_outreach_log"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    campaign_id = Column(UUID(as_uuid=True), ForeignKey("forgecad_outreach_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("forgecad_users.id", ondelete="CASCADE"), nullable=False, index=True)
    email = Column(String(255), nullable=False)

    status = Column(String(20), nullable=False, default="sent")  # sent, failed
    error = Column(String(500))
    credits_granted = Column(Integer, default=0)

    sent_at = Column(DateTime(timezone=True), server_default=func.now())
