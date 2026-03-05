"""
Project models
"""
from sqlalchemy import Column, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class Project(Base):
    __tablename__ = "forgecad_projects"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), nullable=False, index=True)
    org_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_organizations.id', ondelete='SET NULL'), index=True)

    name = Column(String(255), nullable=False)
    description = Column(Text)
    thumbnail_url = Column(String(500))
    is_public = Column(Boolean, default=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
