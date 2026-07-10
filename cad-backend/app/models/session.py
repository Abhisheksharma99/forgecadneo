"""
CAD Session models
"""
from sqlalchemy import Column, String, Text, DateTime, Integer, ForeignKey, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class CADSession(Base):
    __tablename__ = "forgecad_cad_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='CASCADE'), nullable=True, index=True)
    project_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_projects.id', ondelete='SET NULL'), index=True)
    drawing_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_drawings.id', ondelete='SET NULL'), index=True)

    scad_code = Column(Text, nullable=False)
    parameters = Column(JSONB)
    chat_history = Column(JSONB)

    name = Column(String(255))
    drawing_path = Column(String(500))
    stl_path = Column(String(500))
    step_path = Column(String(500))
    intent = Column(JSONB)
    description = Column(Text)
    workflow_step = Column(String(50))
    workflow_mode = Column(String(50), default='hybrid')
    reference_crops = Column(JSONB, default=list)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    last_accessed = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index('ix_cad_sessions_user_created', 'user_id', 'created_at'),
    )


class SessionHistory(Base):
    __tablename__ = "forgecad_session_history"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_cad_sessions.id', ondelete='CASCADE'), nullable=False, index=True)

    scad_code = Column(Text, nullable=False)
    parameters = Column(JSONB)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    sequence_number = Column(Integer, nullable=False)
