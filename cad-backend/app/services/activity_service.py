"""
Activity logging helper
"""
import logging
from sqlalchemy.orm import Session
from fastapi import Request

from app.models.activity import ActivityLog

logger = logging.getLogger(__name__)


def log_activity(
    db: Session,
    user_id=None,
    action: str = "",
    resource_type: str = None,
    resource_id=None,
    details: dict = None,
    request: Request = None,
):
    """
    Create an activity log entry.
    Non-blocking — swallows exceptions so it never disrupts the main flow.
    """
    try:
        ip = None
        user_agent = None
        if request:
            ip = request.client.host if request.client else None
            user_agent = request.headers.get("user-agent", "")[:500]

        entry = ActivityLog(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            details=details,
            ip_address=ip,
            user_agent=user_agent,
        )
        db.add(entry)
        db.commit()
    except Exception as e:
        logger.error(f"Activity log failed: {e}")
        try:
            db.rollback()
        except Exception:
            pass
