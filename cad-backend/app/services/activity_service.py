"""
Activity logging helper
"""
import logging
import uuid
from sqlalchemy.orm import Session
from fastapi import Request

from app.models.activity import ActivityLog

logger = logging.getLogger(__name__)


def _normalize_resource_id(resource_id, details: dict | None):
    """
    ActivityLog.resource_id is a UUID column, but some resources such as
    payment order references use string identifiers like `fcn_xxx`.

    Preserve those references in details while storing NULL in the UUID field.
    """
    if resource_id is None:
        return None, details

    if isinstance(resource_id, uuid.UUID):
        return resource_id, details

    try:
        return uuid.UUID(str(resource_id)), details
    except (ValueError, TypeError, AttributeError):
        enriched = dict(details or {})
        enriched.setdefault("resource_ref", str(resource_id))
        return None, enriched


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
        normalized_resource_id, normalized_details = _normalize_resource_id(resource_id, details)
        ip = None
        user_agent = None
        if request:
            ip = request.client.host if request.client else None
            user_agent = request.headers.get("user-agent", "")[:500]

        entry = ActivityLog(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=normalized_resource_id,
            details=normalized_details,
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
