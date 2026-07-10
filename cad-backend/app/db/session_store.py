"""
Persistent Session Storage using PostgreSQL (via SQLAlchemy)

Replaces the SQLite implementation so sessions survive container rebuilds
and are accessible from any device.
"""

import uuid as uuid_mod
import logging
from typing import Dict, Any, Optional, List
from datetime import datetime, timedelta, timezone

from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.session import CADSession, SessionHistory

logger = logging.getLogger(__name__)


def _to_uuid(value: str) -> uuid_mod.UUID:
    """Convert a string to a UUID object."""
    if isinstance(value, uuid_mod.UUID):
        return value
    return uuid_mod.UUID(value)


class SessionStore:
    """
    Persistent session storage using PostgreSQL via SQLAlchemy.

    Drop-in replacement for the old SQLite SessionStore — same public API,
    same return types, but backed by the existing PostgreSQL database.
    """

    def __init__(self):
        logger.info("[SessionStore] PostgreSQL session store initialized")

    def _get_db(self) -> Session:
        """Get a new SQLAlchemy database session."""
        return SessionLocal()

    def create_session(
        self,
        session_id: str,
        scad_code: str,
        parameters: List[Dict[str, Any]],
        drawing_path: Optional[str] = None,
        stl_path: Optional[str] = None,
        step_path: Optional[str] = None,
        description: Optional[str] = None,
        intent: Optional[Dict[str, Any]] = None,
        chat_history: Optional[List[Dict]] = None,
        workflow_step: Optional[str] = None,
        workflow_mode: Optional[str] = "hybrid",
        reference_crops: Optional[List[Dict[str, Any]]] = None,
        user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Create a new session."""
        db = self._get_db()
        try:
            session = CADSession(
                id=_to_uuid(session_id),
                user_id=_to_uuid(user_id) if user_id else None,
                scad_code=scad_code,
                parameters=parameters,
                drawing_path=drawing_path,
                stl_path=stl_path,
                step_path=step_path,
                description=description,
                intent=intent,
                chat_history=chat_history or [],
                workflow_step=workflow_step,
                workflow_mode=workflow_mode or "hybrid",
                reference_crops=reference_crops or [],
            )
            db.add(session)
            db.commit()
            logger.info(f"[SessionStore] Created session {session_id}")
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR creating session {session_id}: {e}")
            raise
        finally:
            db.close()

        return self.get_session(session_id)

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Get session by ID."""
        db = self._get_db()
        try:
            row = db.query(CADSession).filter(
                CADSession.id == _to_uuid(session_id)
            ).first()

            if not row:
                return None

            return self._row_to_dict(row)
        finally:
            db.close()

    def update_session(self, session_id: str, **updates) -> None:
        """Update session fields."""
        db = self._get_db()
        try:
            row = db.query(CADSession).filter(
                CADSession.id == _to_uuid(session_id)
            ).first()

            if not row:
                logger.warning(f"[SessionStore] Session {session_id} not found for update")
                return

            for key, value in updates.items():
                if hasattr(row, key):
                    setattr(row, key, value)
                elif key == "name":
                    row.name = value
                else:
                    logger.warning(f"[SessionStore] Unknown field '{key}' in update")

            # updated_at is handled by onupdate in the model
            db.commit()
            logger.info(f"[SessionStore] Updated session {session_id}: {list(updates.keys())}")
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR updating session {session_id}: {e}")
            raise
        finally:
            db.close()

    def add_to_history(self, session_id: str, code: str) -> None:
        """Add code to session history for undo."""
        db = self._get_db()
        try:
            # Get next sequence number
            max_seq = db.query(func.max(SessionHistory.sequence_number)).filter(
                SessionHistory.session_id == _to_uuid(session_id)
            ).scalar()
            next_seq = (max_seq or 0) + 1

            entry = SessionHistory(
                session_id=_to_uuid(session_id),
                scad_code=code,
                sequence_number=next_seq,
            )
            db.add(entry)
            db.commit()
            logger.info(f"[SessionStore] Added history entry #{next_seq} for session {session_id}")
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR adding history for {session_id}: {e}")
            raise
        finally:
            db.close()

    def get_history(self, session_id: str, limit: int = 10) -> List[Dict[str, Any]]:
        """Get code history for a session."""
        db = self._get_db()
        try:
            rows = db.query(SessionHistory).filter(
                SessionHistory.session_id == _to_uuid(session_id)
            ).order_by(desc(SessionHistory.sequence_number)).limit(limit).all()

            return [
                {
                    "code": row.scad_code,
                    "timestamp": row.created_at.isoformat() if row.created_at else None,
                }
                for row in rows
            ]
        finally:
            db.close()

    def pop_history(self, session_id: str) -> Optional[str]:
        """Pop the most recent history entry (for undo)."""
        db = self._get_db()
        try:
            row = db.query(SessionHistory).filter(
                SessionHistory.session_id == _to_uuid(session_id)
            ).order_by(desc(SessionHistory.sequence_number)).first()

            if not row:
                return None

            code = row.scad_code
            db.delete(row)
            db.commit()
            logger.info(f"[SessionStore] Popped history entry for session {session_id}")
            return code
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR popping history for {session_id}: {e}")
            raise
        finally:
            db.close()

    def delete_session(self, session_id: str, user_id: Optional[str] = None) -> bool:
        """Delete a session and its history. If user_id provided, verifies ownership."""
        db = self._get_db()
        try:
            query = db.query(CADSession).filter(
                CADSession.id == _to_uuid(session_id)
            )
            if user_id:
                query = query.filter(CADSession.user_id == _to_uuid(user_id))

            deleted = query.delete(synchronize_session="fetch")

            # History is deleted by CASCADE, but also delete explicitly for safety
            db.query(SessionHistory).filter(
                SessionHistory.session_id == _to_uuid(session_id)
            ).delete(synchronize_session="fetch")

            db.commit()
            logger.info(f"[SessionStore] Deleted session {session_id} (deleted={deleted > 0})")
            return deleted > 0
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR deleting session {session_id}: {e}")
            raise
        finally:
            db.close()

    def list_sessions(
        self,
        limit: int = 50,
        offset: int = 0,
        user_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """List recent sessions, optionally filtered by user_id."""
        db = self._get_db()
        try:
            query = db.query(
                CADSession.id,
                CADSession.description,
                CADSession.created_at,
                CADSession.updated_at,
            )

            if user_id:
                query = query.filter(CADSession.user_id == _to_uuid(user_id))

            rows = query.order_by(desc(CADSession.created_at)).offset(offset).limit(limit).all()

            return [
                {
                    "session_id": str(row.id),
                    "description": row.description,
                    "created_at": row.created_at.isoformat() if row.created_at else None,
                    "updated_at": row.updated_at.isoformat() if row.updated_at else None,
                }
                for row in rows
            ]
        finally:
            db.close()

    def cleanup_old_sessions(self, days: int = 30) -> int:
        """Delete sessions older than N days."""
        db = self._get_db()
        try:
            cutoff = datetime.now(timezone.utc) - timedelta(days=days)

            count = db.query(CADSession).filter(
                CADSession.created_at < cutoff,
                CADSession.updated_at == None  # noqa: E711 — SQLAlchemy IS NULL
            ).delete(synchronize_session="fetch")

            db.commit()
            logger.info(f"[SessionStore] Cleaned up {count} old sessions")
            return count
        except Exception as e:
            db.rollback()
            logger.error(f"[SessionStore] ERROR cleaning up sessions: {e}")
            raise
        finally:
            db.close()

    @staticmethod
    def _row_to_dict(row: CADSession) -> Dict[str, Any]:
        """Convert a CADSession ORM object to the dict format expected by hybrid_api."""
        return {
            "session_id": str(row.id),
            "user_id": str(row.user_id) if row.user_id else None,
            "scad_code": row.scad_code,
            "parameters": row.parameters if row.parameters is not None else [],
            "drawing_path": row.drawing_path,
            "stl_path": row.stl_path,
            "step_path": row.step_path,
            "chat_history": row.chat_history if row.chat_history is not None else [],
            "intent": row.intent,
            "description": row.description,
            "workflow_step": row.workflow_step,
            "workflow_mode": row.workflow_mode or "hybrid",
            "reference_crops": row.reference_crops if row.reference_crops is not None else [],
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }


# Global instance
_store = None


def get_session_store() -> SessionStore:
    """Get the global session store instance."""
    global _store
    if _store is None:
        _store = SessionStore()
    return _store
