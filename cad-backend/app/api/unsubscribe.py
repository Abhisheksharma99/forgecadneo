"""
Public unsubscribe endpoint -- no authentication required.
Handles one-click unsubscribe from retention/marketing emails.
Transactional emails (verification, password reset, payment receipts) are never affected.
"""
import logging
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session
from typing import Optional

from app.core.database import get_db
from app.models.email_event import EmailUnsubscribe

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["unsubscribe"])


class UnsubscribeRequest(BaseModel):
    email: EmailStr
    reason: Optional[str] = None


@router.post("/unsubscribe")
def unsubscribe(body: UnsubscribeRequest, db: Session = Depends(get_db)):
    """
    Unsubscribe an email address from marketing/retention emails.
    No authentication required -- this must work from email link clicks.
    Always returns success (even if already unsubscribed) to prevent enumeration.
    """
    existing = db.query(EmailUnsubscribe).filter(
        EmailUnsubscribe.email == body.email
    ).first()

    if not existing:
        unsub = EmailUnsubscribe(
            email=body.email,
            reason=body.reason,
        )
        # Try to link to user account
        from app.models.user import User
        user = db.query(User).filter(User.email == body.email).first()
        if user:
            unsub.user_id = user.id

        db.add(unsub)
        db.commit()
        logger.info(f"User unsubscribed from marketing emails: {body.email}")

    return {
        "message": "You have been unsubscribed from marketing emails. You will still receive transactional emails (password resets, payment receipts, etc.)."
    }


@router.get("/unsubscribe")
def unsubscribe_via_link(
    email: str = Query(..., description="Email to unsubscribe"),
    db: Session = Depends(get_db),
):
    """
    Handle one-click unsubscribe from email links (GET method).
    Returns a simple HTML confirmation page.
    """
    existing = db.query(EmailUnsubscribe).filter(
        EmailUnsubscribe.email == email
    ).first()

    if not existing:
        unsub = EmailUnsubscribe(email=email)
        from app.models.user import User
        user = db.query(User).filter(User.email == email).first()
        if user:
            unsub.user_id = user.id
        db.add(unsub)
        db.commit()
        logger.info(f"User unsubscribed via link: {email}")

    from starlette.responses import HTMLResponse
    return HTMLResponse(content=f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Unsubscribed</title></head>
<body style="margin:0;padding:0;background:#050506;font-family:system-ui,sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;">
  <div style="max-width:400px;padding:40px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;text-align:center;">
    <h1 style="color:#fafaf9;font-size:20px;margin:0 0 12px;">Unsubscribed</h1>
    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0 0 16px;">
      You have been unsubscribed from ForgeCad Neo marketing emails.
    </p>
    <p style="color:#6b6b67;font-size:12px;margin:0;">
      You will still receive important transactional emails (password resets, payment receipts).
    </p>
  </div>
</body>
</html>""", status_code=200)


def is_unsubscribed(db: Session, email: str) -> bool:
    """Check if an email address is on the unsubscribe list."""
    return db.query(EmailUnsubscribe).filter(
        EmailUnsubscribe.email == email
    ).first() is not None
