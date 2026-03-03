"""
Email verification service using Brevo (formerly Sendinblue)
"""
import logging
import random
import string
from datetime import datetime, timedelta
from jose import jwt
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"


def create_verification_token(user_id: str) -> str:
    """Create a JWT token for email verification."""
    expire = datetime.utcnow() + timedelta(hours=settings.VERIFICATION_TOKEN_EXPIRE_HOURS)
    to_encode = {
        "sub": str(user_id),
        "type": "email_verification",
        "exp": expire,
    }
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_verification_token(token: str) -> dict:
    """Decode and validate a verification token. Raises on invalid/expired."""
    payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    if payload.get("type") != "email_verification":
        raise ValueError("Invalid token type")
    return payload


def generate_verification_code() -> str:
    """Generate a 6-digit numeric verification code."""
    return "".join(random.choices(string.digits, k=6))


def _build_verification_html(username: str, verification_url: str, code: str) -> str:
    """Build the verification email HTML body with both link and code."""
    return f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(232,162,62,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x2B21;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">Verify Your Email</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">Welcome to ForgeCad Neo, {username}!</p>
    </div>
    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:28px;">
      Click the button below to verify your email address, or enter the verification code manually.
    </p>

    <!-- Verification Code -->
    <div style="text-align:center;margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.08);border:1px solid rgba(232,162,62,0.2);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Your verification code</p>
      <p style="color:#e8a23e;font-size:36px;font-weight:800;margin:0;letter-spacing:8px;font-family:'Courier New',monospace;">{code}</p>
      <p style="color:#6b6b67;font-size:11px;margin:8px 0 0;">Enter this code on the verification page</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{verification_url}"
         style="display:inline-block;padding:14px 36px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Verify Email Address
      </a>
    </div>
    <p style="color:#6b6b67;font-size:12px;line-height:1.6;">
      If the button doesn't work, copy and paste this link into your browser:<br>
      <a href="{verification_url}" style="color:#e8a23e;word-break:break-all;">{verification_url}</a>
    </p>
    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      This code and link expire in {settings.VERIFICATION_TOKEN_EXPIRE_HOURS} hours. If you didn't create an account, please ignore this email.
    </p>
  </div>
</body>
</html>"""


async def send_verification_email(email: str, username: str, token: str, code: str, frontend_url: str | None = None) -> bool:
    """
    Send verification email via Brevo API.
    Returns True on success, False on failure (non-blocking).
    """
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping verification email")
        return False

    base_url = frontend_url or settings.FRONTEND_URL
    verification_url = f"{base_url}/verify-email?token={token}"
    html_body = _build_verification_html(username, verification_url, code)

    payload = {
        "sender": {
            "name": settings.BREVO_FROM_NAME,
            "email": settings.BREVO_FROM_EMAIL,
        },
        "to": [{"email": email, "name": username}],
        "subject": f"Verify your ForgeCad Neo account — Code: {code}",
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
            logger.info(f"Verification email sent to {email} via Brevo")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send verification email via Brevo: {e}")
        return False
