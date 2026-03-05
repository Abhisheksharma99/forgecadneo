"""
Activity log model
"""
from sqlalchemy import Column, String, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB, INET
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class ActivityLog(Base):
    __tablename__ = "forgecad_activity_log"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='SET NULL'), index=True)
    org_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_organizations.id', ondelete='SET NULL'), index=True)

    action = Column(String(100), nullable=False, index=True)
    resource_type = Column(String(50))
    resource_id = Column(UUID(as_uuid=True))
    details = Column(JSONB)

    ip_address = Column(INET)
    user_agent = Column(String(500))

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
