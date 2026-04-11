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


def create_password_reset_token(user_id: str) -> str:
    """Create a JWT token for password reset (1 hour expiry)."""
    expire = datetime.utcnow() + timedelta(hours=1)
    to_encode = {
        "sub": str(user_id),
        "type": "password_reset",
        "exp": expire,
    }
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_password_reset_token(token: str) -> dict:
    """Decode and validate a password reset token. Raises on invalid/expired."""
    payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    if payload.get("type") != "password_reset":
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


async def send_org_invite_email(email: str, org_name: str, invite_token: str, invited_by: str, frontend_url: str | None = None) -> bool:
    """Send an organization invite email via Brevo."""
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping invite email")
        return False

    base_url = frontend_url or settings.FRONTEND_URL
    invite_url = f"{base_url}/accept-invite?token={invite_token}"

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">You're Invited!</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">{invited_by} has invited you to join <strong style="color:#e8a23e;">{org_name}</strong> on ForgeCad Neo.</p>
    </div>
    <div style="text-align:center;margin-bottom:28px;">
      <a href="{invite_url}"
         style="display:inline-block;padding:14px 36px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Accept Invitation
      </a>
    </div>
    <p style="color:#6b6b67;font-size:12px;text-align:center;">This invitation expires in 7 days.</p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": email}],
        "subject": f"You're invited to join {org_name} on ForgeCad Neo",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        return resp.status_code in (200, 201)
    except Exception as e:
        logger.error(f"Failed to send invite email: {e}")
        return False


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


async def send_password_reset_email(email: str, username: str, reset_token: str, reset_code: str, frontend_url: str | None = None) -> bool:
    """Send password reset email via Brevo."""
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping password reset email")
        return False

    base_url = frontend_url or settings.FRONTEND_URL
    reset_url = f"{base_url}/reset-password?token={reset_token}"

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(232,162,62,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x1F512;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">Reset Your Password</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">Hi {username}, we received a password reset request.</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.08);border:1px solid rgba(232,162,62,0.2);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Your reset code</p>
      <p style="color:#e8a23e;font-size:36px;font-weight:800;margin:0;letter-spacing:8px;font-family:'Courier New',monospace;">{reset_code}</p>
      <p style="color:#6b6b67;font-size:11px;margin:8px 0 0;">Enter this code on the reset page</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{reset_url}"
         style="display:inline-block;padding:14px 36px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Reset Password
      </a>
    </div>
    <p style="color:#6b6b67;font-size:12px;line-height:1.6;">
      If the button doesn't work, copy and paste this link:<br>
      <a href="{reset_url}" style="color:#e8a23e;word-break:break-all;">{reset_url}</a>
    </p>
    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      This code and link expire in 1 hour. If you didn't request a password reset, please ignore this email.
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": email, "name": username}],
        "subject": f"Reset your ForgeCad Neo password — Code: {reset_code}",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        if resp.status_code in (200, 201):
            logger.info(f"Password reset email sent to {email}")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send password reset email: {e}")
        return False


async def send_feedback_outreach_email(
    email: str,
    username: str,
    tier: str,
    credits_remaining: int,
    bonus_credits: int = 5,
    frontend_url: str | None = None,
) -> bool:
    """
    Send personalized feedback outreach email to an existing user.
    Asks for feedback, improvement suggestions, and offers bonus credits.
    Returns True on success.
    """
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping outreach email")
        return False

    base_url = frontend_url or settings.FRONTEND_URL
    display_name = username or "there"
    tier_label = tier.capitalize() if tier else "Free"

    # Build personalized credit offer section
    credit_section = ""
    if bonus_credits > 0:
        credit_section = f"""
    <div style="margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.08);border:1px solid rgba(232,162,62,0.2);border-radius:12px;text-align:center;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Your bonus reward</p>
      <p style="color:#e8a23e;font-size:42px;font-weight:800;margin:0;">+{bonus_credits}</p>
      <p style="color:#a8a8a3;font-size:14px;margin:8px 0 0;">free AI generation credits</p>
      <p style="color:#6b6b67;font-size:12px;margin:4px 0 0;">Just reply to this email with your feedback to claim them!</p>
    </div>"""

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(232,162,62,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x2B21;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">Hi {display_name}, we'd love your feedback!</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">You're on the <strong style="color:#e8a23e;">{tier_label}</strong> plan &bull; {credits_remaining} credits remaining</p>
    </div>

    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:8px;">
      Thank you for being part of ForgeCad Neo! We're building this for engineers like you, and your input directly shapes what we build next.
    </p>

    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:24px;">
      We'd love to hear from you on:
    </p>

    <div style="margin-bottom:24px;padding:20px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;margin:0 0 12px;font-weight:600;">Quick questions:</p>
      <ul style="color:#a8a8a3;font-size:13px;line-height:2;margin:0;padding-left:20px;">
        <li>How has your experience been so far with ForgeCad Neo?</li>
        <li>What feature would make the biggest difference in your workflow?</li>
        <li>Is there anything confusing or frustrating about the tool?</li>
        <li>What CAD formats or operations do you wish we supported?</li>
      </ul>
    </div>
    {credit_section}
    <div style="text-align:center;margin-bottom:28px;">
      <a href="{base_url}"
         style="display:inline-block;padding:14px 36px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Open ForgeCad Neo
      </a>
    </div>

    <p style="color:#6b6b67;font-size:13px;line-height:1.6;text-align:center;">
      Simply <strong style="color:#a8a8a3;">reply to this email</strong> with your thoughts — even a one-liner helps!
    </p>

    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      You're receiving this because you signed up for ForgeCad Neo. We respect your time and won't spam you.
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": email, "name": username or email}],
        "replyTo": {"email": "abhisheksharma999r@gmail.com", "name": "Abhishek — ForgeCad Neo"},
        "subject": f"{display_name}, we'd love your feedback on ForgeCad Neo (+{bonus_credits} free credits!)" if bonus_credits > 0 else f"{display_name}, we'd love your feedback on ForgeCad Neo",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        if resp.status_code in (200, 201):
            logger.info(f"Feedback outreach email sent to {email}")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send feedback outreach email to {email}: {e}")
        return False


async def send_admin_new_registration_email(
    user_email: str,
    username: str,
    full_name: str | None,
    company: str | None,
    job_title: str | None,
    registration_time: str,
    total_user_count: int,
) -> bool:
    """
    Send notification email to admin when a new user registers.
    Returns True on success, False on failure (non-blocking).
    """
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping admin registration notification")
        return False

    if not settings.ADMIN_NOTIFICATION_EMAIL:
        logger.warning("ADMIN_NOTIFICATION_EMAIL not set — skipping admin registration notification")
        return False

    # Build detail rows for user info
    detail_rows = f"""
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Email</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;font-weight:600;">{user_email}</td></tr>
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Username</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{username}</td></tr>"""

    if full_name:
        detail_rows += f"""
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Full Name</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{full_name}</td></tr>"""
    if company:
        detail_rows += f"""
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Company</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{company}</td></tr>"""
    if job_title:
        detail_rows += f"""
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Job Title</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{job_title}</td></tr>"""

    detail_rows += f"""
      <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Registered At</td>
          <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;font-family:'Courier New',monospace;">{registration_time}</td></tr>"""

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(76,175,80,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x1F389;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">New User Registration</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">A new user just signed up on ForgeCad Neo</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;padding:24px;background:rgba(76,175,80,0.08);border:1px solid rgba(76,175,80,0.2);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Total registered users</p>
      <p style="color:#4CAF50;font-size:42px;font-weight:800;margin:0;">{total_user_count}</p>
    </div>

    <div style="margin-bottom:28px;padding:0;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;overflow:hidden;">
      <table style="width:100%;border-collapse:collapse;">
        {detail_rows}
      </table>
    </div>

    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      ForgeCad Neo Admin Notification
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": settings.ADMIN_NOTIFICATION_EMAIL}],
        "subject": f"New User Registration: {username} ({user_email})",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        if resp.status_code in (200, 201):
            logger.info(f"Admin notification sent for new registration: {user_email}")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send admin registration notification: {e}")
        return False


async def send_admin_created_account_email(email: str, username: str, temp_password: str, org_name: str | None = None, frontend_url: str | None = None) -> bool:
    """Send welcome email with temp credentials for admin-created accounts."""
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping admin-created account email")
        return False

    base_url = frontend_url or settings.FRONTEND_URL
    login_url = f"{base_url}/login"
    org_line = f' in <strong style="color:#e8a23e;">{org_name}</strong>' if org_name else ""

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(232,162,62,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#x2B21;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">Welcome to ForgeCad Neo!</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">An account has been created for you{org_line}.</p>
    </div>

    <div style="margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.08);border:1px solid rgba(232,162,62,0.2);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 12px;text-transform:uppercase;letter-spacing:1px;">Your login credentials</p>
      <p style="color:#a8a8a3;font-size:14px;margin:0 0 8px;"><strong style="color:#fafaf9;">Email:</strong> {email}</p>
      <p style="color:#a8a8a3;font-size:14px;margin:0 0 8px;"><strong style="color:#fafaf9;">Temp Password:</strong> <code style="color:#e8a23e;background:rgba(232,162,62,0.1);padding:2px 8px;border-radius:4px;font-size:15px;">{temp_password}</code></p>
      <p style="color:#e8a23e;font-size:12px;margin:8px 0 0;font-weight:600;">You will be asked to change your password on first login.</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{login_url}"
         style="display:inline-block;padding:14px 36px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Login Now
      </a>
    </div>
    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      If you did not expect this email, please contact your organization administrator.
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": email, "name": username}],
        "subject": "Your ForgeCad Neo account has been created",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        if resp.status_code in (200, 201):
            logger.info(f"Admin-created account email sent to {email}")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send admin-created account email: {e}")
        return False


async def send_admin_payment_received_email(
    *,
    customer_email: str,
    username: str | None,
    plan_type: str,
    order_id: str,
    amount_display: str,
    payment_status: str,
    payment_method: str | None = None,
) -> bool:
    """Send an admin notification whenever a customer payment is confirmed."""
    if not settings.BREVO_API_KEY:
        logger.warning("BREVO_API_KEY not set — skipping admin payment notification")
        return False

    if not settings.ADMIN_NOTIFICATION_EMAIL:
        logger.warning("ADMIN_NOTIFICATION_EMAIL not set — skipping admin payment notification")
        return False

    display_name = username or customer_email
    payment_method_display = payment_method or "Captured via gateway"

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:rgba(76,175,80,0.15);border-radius:12px;line-height:48px;font-size:24px;">&#8377;</div>
      <h1 style="color:#fafaf9;font-size:22px;margin:16px 0 4px;font-weight:700;">Customer Payment Received</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">A customer payment was successfully confirmed on ForgeCad Neo</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;padding:24px;background:rgba(76,175,80,0.08);border:1px solid rgba(76,175,80,0.2);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Captured amount</p>
      <p style="color:#4CAF50;font-size:42px;font-weight:800;margin:0;">{amount_display}</p>
      <p style="color:#a8a8a3;font-size:13px;margin:8px 0 0;">Plan: <strong style="color:#fafaf9;text-transform:capitalize;">{plan_type}</strong></p>
    </div>

    <div style="margin-bottom:28px;padding:0;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;overflow:hidden;">
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Customer</td>
            <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;font-weight:600;">{display_name}</td></tr>
        <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Email</td>
            <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{customer_email}</td></tr>
        <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Order ID</td>
            <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;font-family:'Courier New',monospace;">{order_id}</td></tr>
        <tr><td style="color:#6b6b67;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">Status</td>
            <td style="color:#fafaf9;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,0.04);font-size:13px;">{payment_status}</td></tr>
        <tr><td style="color:#6b6b67;padding:8px 12px;font-size:13px;">Payment Method</td>
            <td style="color:#fafaf9;padding:8px 12px;font-size:13px;">{payment_method_display}</td></tr>
      </table>
    </div>

    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      ForgeCad Neo Admin Notification
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": settings.ADMIN_NOTIFICATION_EMAIL}],
        "subject": f"Payment received: {amount_display} from {customer_email}",
        "htmlContent": html_body,
    }

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(BREVO_API_URL, json=payload, headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            })
        if resp.status_code in (200, 201):
            logger.info("Admin payment notification sent for %s", order_id)
            return True
        logger.error("Brevo API error %s: %s", resp.status_code, resp.text)
        return False
    except Exception as e:
        logger.error("Failed to send admin payment notification: %s", e)
        return False
