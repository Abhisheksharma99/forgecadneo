"""
Centralized error logging and alert service.

Usage:
    from app.services.error_service import log_error, log_llm_error, log_generation_error

    # General error logging
    log_error(
        error_type="internal_error",
        message="Something went wrong",
        source="my_module",
        severity="error",
    )

    # LLM-specific (auto severity=critical, auto alert)
    log_llm_error(message="Timeout after 120s", model="gemini-3.1-pro", source="scad_generator")

    # Generation-specific (auto severity=error, auto alert)
    log_generation_error(message="Empty code returned", source="hybrid_api", user_id=uid)
"""
import logging
import traceback as tb_module
import threading
from typing import Optional
from datetime import datetime, timezone
import uuid as uuid_module

import httpx

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.error_log import ErrorLog

logger = logging.getLogger(__name__)

# Throttle email alerts: track last alert time per error_type
_last_alert_time: dict[str, datetime] = {}
_alert_lock = threading.Lock()
ALERT_COOLDOWN_SECONDS = 300  # 5 minutes between alerts for same error type

# Error types that always trigger email alerts
ALERT_ERROR_TYPES = {"llm_timeout", "llm_api_error", "generation_failed"}


def log_error(
    error_type: str,
    message: str,
    source: str,
    severity: str = "error",
    traceback_str: str = None,
    user_id=None,
    session_id: str = None,
    model_used: str = None,
    request=None,
    details: dict = None,
    send_alert: bool = None,
) -> Optional[str]:
    """
    Central error logging function. Logs to database and optionally sends email alert.

    Args:
        error_type: Category of error (llm_timeout, llm_api_error, generation_failed, code_truncated, internal_error)
        message: Human-readable error description
        source: Module/function that raised the error
        severity: 'critical', 'error', or 'warning'
        traceback_str: Traceback text (auto-captured from active exception if None)
        user_id: UUID of affected user (if applicable)
        session_id: CAD session ID (if applicable)
        model_used: AI model that was involved (if applicable)
        request: FastAPI Request object (for IP, path, user-agent)
        details: Additional structured data
        send_alert: Force alert on/off. None = auto-decide based on severity/error_type

    Returns:
        The error log ID (as string) or None on failure.
    """
    try:
        # Auto-capture traceback from active exception if not provided
        if traceback_str is None:
            current_tb = tb_module.format_exc()
            if current_tb and current_tb.strip() != "NoneType: None":
                traceback_str = current_tb

        # Truncate traceback to prevent DB bloat
        if traceback_str and len(traceback_str) > 5000:
            traceback_str = traceback_str[:5000] + "\n... [truncated]"

        # Extract request context
        ip_address = None
        user_agent_str = None
        request_path = None
        request_method = None
        if request:
            try:
                ip_address = request.client.host if request.client else None
                user_agent_str = (request.headers.get("user-agent") or "")[:500]
                request_path = str(request.url.path) if hasattr(request, 'url') else None
                request_method = request.method if hasattr(request, 'method') else None
            except Exception:
                pass

        # Convert user_id to proper UUID if it's a string
        uid = None
        if user_id:
            try:
                uid = user_id if isinstance(user_id, uuid_module.UUID) else uuid_module.UUID(str(user_id))
            except (ValueError, AttributeError):
                pass

        # Create isolated DB session to avoid corrupting caller's transaction
        db = SessionLocal()
        try:
            entry = ErrorLog(
                user_id=uid,
                severity=severity,
                error_type=error_type,
                source=source,
                message=message[:2000],  # Truncate long messages
                traceback=traceback_str,
                request_path=request_path,
                request_method=request_method,
                session_id=session_id,
                model_used=model_used,
                details=details,
                ip_address=ip_address,
                user_agent=user_agent_str,
            )
            db.add(entry)
            db.commit()
            db.refresh(entry)
            error_id = str(entry.id)
        except Exception as db_err:
            logger.error(f"Failed to persist error log to DB: {db_err}")
            try:
                db.rollback()
            except Exception:
                pass
            error_id = None
        finally:
            db.close()

        # Decide whether to send email alert
        should_alert = send_alert
        if should_alert is None:
            should_alert = severity == "critical" or error_type in ALERT_ERROR_TYPES

        if should_alert:
            _maybe_send_alert(
                error_type=error_type,
                message=message,
                source=source,
                severity=severity,
                user_id=str(user_id) if user_id else None,
                model_used=model_used,
                traceback_str=traceback_str,
                request_path=request_path,
            )

        return error_id

    except Exception as e:
        # Never let error logging disrupt the application
        logger.error(f"Error logging itself failed: {e}")
        return None


def _maybe_send_alert(
    error_type: str,
    message: str,
    source: str,
    severity: str,
    user_id: str = None,
    model_used: str = None,
    traceback_str: str = None,
    request_path: str = None,
):
    """Check throttle and dispatch email alert in background thread."""
    now = datetime.now(timezone.utc)

    with _alert_lock:
        last_sent = _last_alert_time.get(error_type)
        if last_sent and (now - last_sent).total_seconds() < ALERT_COOLDOWN_SECONDS:
            return  # Throttled
        _last_alert_time[error_type] = now

    # Fire-and-forget in background thread (sync httpx call)
    thread = threading.Thread(
        target=_send_alert_sync,
        args=(error_type, message, source, severity, user_id, model_used, traceback_str, request_path),
        daemon=True,
    )
    thread.start()


def _send_alert_sync(
    error_type: str,
    message: str,
    source: str,
    severity: str,
    user_id: str = None,
    model_used: str = None,
    traceback_str: str = None,
    request_path: str = None,
):
    """Send error alert email synchronously (called from background thread)."""
    if not settings.BREVO_API_KEY or not settings.ADMIN_NOTIFICATION_EMAIL:
        return

    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    # Severity color
    severity_colors = {
        "critical": ("#ef4444", "rgba(239,68,68,0.15)", "rgba(239,68,68,0.3)"),
        "error": ("#f97316", "rgba(249,115,22,0.15)", "rgba(249,115,22,0.3)"),
        "warning": ("#eab308", "rgba(234,179,8,0.15)", "rgba(234,179,8,0.3)"),
    }
    color, bg, border = severity_colors.get(severity, severity_colors["error"])

    # Build context rows
    context_rows = ""
    if user_id:
        context_rows += f'<tr><td style="color:#6b6b67;padding:6px 12px;font-size:13px;">User ID</td><td style="color:#fafaf9;padding:6px 12px;font-size:13px;font-family:monospace;">{user_id}</td></tr>'
    if model_used:
        context_rows += f'<tr><td style="color:#6b6b67;padding:6px 12px;font-size:13px;">AI Model</td><td style="color:#fafaf9;padding:6px 12px;font-size:13px;">{model_used}</td></tr>'
    if request_path:
        context_rows += f'<tr><td style="color:#6b6b67;padding:6px 12px;font-size:13px;">Request</td><td style="color:#fafaf9;padding:6px 12px;font-size:13px;font-family:monospace;">{request_path}</td></tr>'

    # Truncate traceback for email
    tb_section = ""
    if traceback_str:
        tb_truncated = traceback_str[:1500]
        tb_section = f"""
    <div style="margin-bottom:28px;padding:16px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;overflow-x:auto;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Traceback</p>
      <pre style="color:#a8a8a3;font-size:11px;font-family:'Courier New',monospace;margin:0;white-space:pre-wrap;word-break:break-all;">{tb_truncated}</pre>
    </div>"""

    html_body = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <div style="max-width:560px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid {border};border-radius:16px;">
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;width:48px;height:48px;background:{bg};border-radius:12px;line-height:48px;font-size:24px;">&#x26A0;</div>
      <h1 style="color:{color};font-size:22px;margin:16px 0 4px;font-weight:700;">{severity.upper()}: {error_type}</h1>
      <p style="color:#6b6b67;font-size:14px;margin:0;">Source: <strong style="color:#a8a8a3;">{source}</strong></p>
      <p style="color:#6b6b67;font-size:12px;margin:4px 0 0;font-family:monospace;">{timestamp}</p>
    </div>

    <div style="margin-bottom:28px;padding:20px;background:{bg};border:1px solid {border};border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;line-height:1.6;margin:0;word-break:break-word;">{message[:500]}</p>
    </div>

    {f'''<div style="margin-bottom:28px;padding:0;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;overflow:hidden;">
      <table style="width:100%;border-collapse:collapse;">{context_rows}</table>
    </div>''' if context_rows else ''}

    {tb_section}

    <hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:28px 0;">
    <p style="color:#3d3d3a;font-size:11px;text-align:center;">
      ForgeCad Neo Error Alert &bull; Check /admin/errors for full details
    </p>
  </div>
</body>
</html>"""

    payload = {
        "sender": {"name": settings.BREVO_FROM_NAME, "email": settings.BREVO_FROM_EMAIL},
        "to": [{"email": settings.ADMIN_NOTIFICATION_EMAIL}],
        "subject": f"[ForgeCadNeo ALERT] {severity.upper()}: {error_type} in {source}",
        "htmlContent": html_body,
    }

    try:
        resp = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            json=payload,
            headers={
                "api-key": settings.BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            timeout=15,
        )
        if resp.status_code in (200, 201):
            logger.info(f"Error alert email sent: {severity} {error_type} in {source}")
        else:
            logger.error(f"Error alert email failed: {resp.status_code} {resp.text}")
    except Exception as e:
        logger.error(f"Failed to send error alert email: {e}")


# ── Convenience functions ─────────────────────────────────────────────


def log_llm_error(message: str, model: str, source: str, **kwargs) -> Optional[str]:
    """Log an LLM-related error (auto severity=critical, auto alert)."""
    return log_error(
        error_type="llm_api_error",
        message=message,
        source=source,
        severity="critical",
        model_used=model,
        **kwargs,
    )


def log_llm_timeout(message: str, model: str, source: str, **kwargs) -> Optional[str]:
    """Log an LLM timeout error (auto severity=critical, auto alert)."""
    return log_error(
        error_type="llm_timeout",
        message=message,
        source=source,
        severity="critical",
        model_used=model,
        **kwargs,
    )


def log_generation_error(message: str, source: str, **kwargs) -> Optional[str]:
    """Log a CAD generation error (auto severity=error, auto alert)."""
    return log_error(
        error_type="generation_failed",
        message=message,
        source=source,
        severity="error",
        **kwargs,
    )
