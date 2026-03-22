"""
Error log model for centralized error tracking
"""
from sqlalchemy import Column, String, Text, DateTime, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB, INET
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class ErrorLog(Base):
    __tablename__ = "forgecad_error_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='SET NULL'), index=True)

    # Error classification
    severity = Column(String(20), nullable=False, index=True)  # 'critical', 'error', 'warning'
    error_type = Column(String(100), nullable=False, index=True)  # 'llm_timeout', 'llm_api_error', 'generation_failed', 'code_truncated', 'internal_error'
    source = Column(String(100), nullable=False)  # module name: 'tool_based_agent', 'scad_generator', 'hybrid_api', etc.

    # Error details
    message = Column(Text, nullable=False)
    traceback = Column(Text)

    # Request context
    request_path = Column(String(500))
    request_method = Column(String(10))
    session_id = Column(String(100))  # CAD session if applicable
    model_used = Column(String(100))  # AI model that failed
    details = Column(JSONB)  # Additional structured data

    ip_address = Column(INET)
    user_agent = Column(String(500))

    # Resolution tracking
    resolved = Column(Integer, default=0)  # 0=open, 1=resolved, 2=ignored
    resolved_at = Column(DateTime(timezone=True))
    resolved_by = Column(UUID(as_uuid=True), ForeignKey('forgecad_users.id', ondelete='SET NULL'))

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
