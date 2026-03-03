"""
Drawing models
"""
from sqlalchemy import Column, String, BigInteger, DateTime, Float, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class Drawing(Base):
    __tablename__ = "forgecad_drawings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), nullable=False, index=True)
    project_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_projects.id', ondelete='SET NULL'), index=True)

    original_filename = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    file_size_bytes = Column(BigInteger, nullable=False)
    mime_type = Column(String(100), nullable=False)
    processed_image_path = Column(String(500))

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    width_px = Column(Integer)
    height_px = Column(Integer)
    detection_confidence = Column(Float)
