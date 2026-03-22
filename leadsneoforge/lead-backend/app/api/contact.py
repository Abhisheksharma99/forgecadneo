"""
Public contact form endpoint — sends email via Brevo.
No authentication required (public-facing).
"""
import logging
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/contact", tags=["contact"])

BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"
CONTACT_RECIPIENT = "abhisheksharma999r@gmail.com"


class ContactRequest(BaseModel):
    name: str
    email: EmailStr
    subject: str
    message: str


def _build_contact_html(name: str, email: str, subject: str, message: str) -> str:
    """Build the contact form notification email HTML."""
    return f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:560px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(232,162,62,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x2709;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">New Contact Form Submission</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">From the ForgeCadNeo website</p>
    </div>

    <div style="margin-bottom:24px;padding:20px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.15);border-radius:12px;">
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="color:#6b6b67;font-size:12px;padding:6px 0;text-transform:uppercase;letter-spacing:1px;width:80px;vertical-align:top;">Name</td>
          <td style="color:#fafaf9;font-size:14px;padding:6px 0;">{name}</td>
        </tr>
        <tr>
          <td style="color:#6b6b67;font-size:12px;padding:6px 0;text-transform:uppercase;letter-spacing:1px;vertical-align:top;">Email</td>
          <td style="color:#e8a23e;font-size:14px;padding:6px 0;"><a href="mailto:{email}" style="color:#e8a23e;text-decoration:none;">{email}</a></td>
        </tr>
        <tr>
          <td style="color:#6b6b67;font-size:12px;padding:6px 0;text-transform:uppercase;letter-spacing:1px;vertical-align:top;">Subject</td>
          <td style="color:#fafaf9;font-size:14px;padding:6px 0;">{subject}</td>
        </tr>
      </table>
    </div>

    <div style="margin-bottom:24px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Message</p>
      <div style="color:#a8a8a3;font-size:14px;line-height:1.7;padding:16px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.04);border-radius:8px;white-space:pre-wrap;">{message}</div>
    </div>

    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:24px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      Reply directly to this email to respond to {name} at {email}.
    </p>
  </div>
</body>
</html>"""


SUBJECT_LABELS = {
    "general": "General Inquiry",
    "support": "Technical Support",
    "sales": "Sales / Enterprise",
    "partnership": "Partnership",
    "feedback": "Feedback",
    "bug": "Bug Report",
}


@router.post("")
async def submit_contact_form(body: ContactRequest):
    """
    Accept a contact form submission and send it via Brevo
    to the ForgeCadNeo team.
    """
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — cannot send contact email")
        raise HTTPException(status_code=503, detail="Email service unavailable")

    # Validate input lengths
    if len(body.name.strip()) < 2:
        raise HTTPException(status_code=422, detail="Name is too short")
    if len(body.message.strip()) < 10:
        raise HTTPException(status_code=422, detail="Message is too short (min 10 characters)")

    subject_label = SUBJECT_LABELS.get(body.subject, body.subject)
    email_subject = f"[ForgeCadNeo Contact] {subject_label} — from {body.name}"

    html_body = _build_contact_html(
        name=body.name.strip(),
        email=body.email.strip(),
        subject=subject_label,
        message=body.message.strip(),
    )

    payload = {
        "sender": {
            "name": settings.BREVO_FROM_NAME,
            "email": settings.BREVO_FROM_EMAIL,
        },
        "to": [{"email": CONTACT_RECIPIENT, "name": "ForgeCadNeo Team"}],
        "replyTo": {"email": body.email.strip(), "name": body.name.strip()},
        "subject": email_subject,
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                BREVO_API_URL,
                json=payload,
                headers={
                    "api-key": settings.BREVO_API_KEY,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
            )

        if resp.status_code in (200, 201):
            logger.info(f"Contact form email sent from {body.email} ({subject_label})")
            return {"status": "sent", "message": "Your message has been sent successfully."}
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            raise HTTPException(status_code=502, detail="Failed to send email. Please try again.")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to send contact email: {e}")
        raise HTTPException(status_code=500, detail="An unexpected error occurred. Please try again later.")
