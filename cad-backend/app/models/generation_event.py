"""Generation event log — the memory of what users generate, accept and refine.

One row per event:
    generate — a /create-from-prompt or /generate-from-drawing call
    accept   — the user accepted the AI draft in the workspace
    refine   — the user asked for changes (tooltip refine or chat)

Aggregated by model_stats_service to compute per-model quality signals
(success rate, acceptance rate, refine rate) and the "best for" badges
shown in the model picker.
"""
from sqlalchemy import Boolean, Column, DateTime, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


class GenerationEvent(Base):
    __tablename__ = "forgecad_generation_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), index=True, nullable=True)
    session_id = Column(String(100), index=True, nullable=True)

    event_type = Column(String(20), nullable=False, index=True)   # 'generate' | 'accept' | 'refine'
    task_type = Column(String(20), nullable=True, index=True)     # 'text_to_3d' | 'image_to_3d'
    model_requested = Column(String(100), nullable=True, index=True)
    model_served = Column(String(100), nullable=True, index=True)
    success = Column(Boolean, nullable=True)

    # Truncated prompt / refine instruction — the corpus for later analysis
    detail = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
