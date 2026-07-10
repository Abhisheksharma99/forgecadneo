"""
Retention & Engagement Email Service for ForgeCadNeo
=====================================================
Automated lifecycle email sequences triggered by user behavior events.

Email Sequence Overview:
  1. Welcome Email         - Immediately on signup (after verification)
  2. First Generation      - 24h after first CAD generation if user hasn't returned
  3. Credits Remaining     - 48h of inactivity when user has unused credits
                             + offer full week of free generation for feedback
  4. All Credits Used      - 1h after credits exhausted (free tier only)
                             + discount offer + free credits for feedback
  5. Feedback Request      - Day 7 after signup, regardless of activity
  6. Win-back              - Day 14+ for dormant users who used credits but never upgraded

Timing & Psychology Reference:
  - All emails use reply-to: abhisheksharma999r@gmail.com (founder personal)
  - All emails BCC: abhisheksharma999r@gmail.com
  - Plain-ish HTML that feels like a personal note, not a marketing blast
  - Each email has A/B subject variants (selected by user_id hash)
  - Unsubscribe link in every email (CAN-SPAM compliant)
"""
import logging
import hashlib
from datetime import datetime, timedelta
from typing import Optional

import httpx
from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.core.config import settings
from app.models.user import User
from app.models.credit import UserCredit, CreditTransaction
from app.models.drawing import Drawing
from app.models.email_event import EmailEvent, EmailUnsubscribe

logger = logging.getLogger(__name__)

BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"

# Transaction types that count as "user activity" for retention logic.
# drawing_2d rows have amount=0 so they don't affect credit balance,
# but they prove the user engaged with the product.
_ACTIVITY_TX_TYPES = ("generation", "drawing_2d")

# ---------------------------------------------------------------------------
# A/B Subject Line Variants
# ---------------------------------------------------------------------------
# Each email type has two subject variants. We deterministically pick one
# based on a hash of the user's ID so the same user always sees the same
# variant (consistent experience) and we get a natural 50/50 split.

SUBJECT_VARIANTS = {
    "welcome": {
        "A": "Your 3 free CAD generations are ready, {name}",
        "B": "{name}, your AI CAD workspace is live",
    },
    "first_generation": {
        "A": "{name}, your first model turned out great -- here's what's next",
        "B": "Nice first build, {name}. Here are 2 ideas to try next",
    },
    "credits_remaining": {
        "A": "{name}, you still have {credits} unused generations left",
        "B": "Your AI credits expire with inactivity -- use them, {name}",
    },
    "credits_exhausted": {
        "A": "{name}, you used all 3 free generations (that's a good sign)",
        "B": "You hit the limit -- unlock 50 more for less than a coffee/day",
    },
    "feedback_request": {
        "A": "{name}, quick question (+ 3 bonus credits for your reply)",
        "B": "What should we build next? You decide, {name}",
    },
    "win_back": {
        "A": "{name}, we miss you -- 5 free credits inside",
        "B": "Still thinking about CAD? Here's 5 credits on us, {name}",
    },
}


def _pick_variant(user_id: str, email_type: str) -> str:
    """Deterministic A/B split based on user ID hash."""
    digest = hashlib.md5(f"{user_id}:{email_type}".encode()).hexdigest()
    return "A" if int(digest[0], 16) < 8 else "B"


def _get_subject(email_type: str, user_id: str, name: str, **kwargs) -> str:
    """Return the appropriate subject line variant with placeholders filled."""
    variant = _pick_variant(str(user_id), email_type)
    template = SUBJECT_VARIANTS[email_type][variant]
    return template.format(name=name, **kwargs)


# ---------------------------------------------------------------------------
# Shared email wrapper
# ---------------------------------------------------------------------------

def _founder_style_wrapper(inner_html: str, preheader: str = "") -> str:
    """
    Wrap content in a minimal, founder-personal email template.
    Deliberately plain-looking to avoid the 'marketing email' feel.
    No heavy graphics, no hero banners -- just a clean dark card that
    matches the ForgeCadNeo UI aesthetic.
    """
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!--[if !mso]><!-->
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap');
  </style>
  <!--<![endif]-->
</head>
<body style="margin:0;padding:0;background:#050506;font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;">
  <!-- Preheader text (hidden, shows in inbox preview) -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">{preheader}</div>

  <div style="max-width:560px;margin:40px auto;padding:40px 32px;background:#0c0c0e;border:1px solid rgba(255,255,255,0.06);border-radius:16px;">
    {inner_html}

    <!-- Founder signature -->
    <div style="margin-top:32px;padding-top:24px;border-top:1px solid rgba(255,255,255,0.06);">
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        Cheers,<br>
        <strong style="color:#fafaf9;">Abhishek Sharma</strong><br>
        <span style="color:#6b6b67;font-size:12px;">Founder, ForgeCad Neo</span>
      </p>
      <p style="color:#6b6b67;font-size:12px;margin:12px 0 0;">
        P.S. Just hit reply -- this goes straight to my inbox. I read every message.
      </p>
    </div>

    <!-- Footer -->
    <div style="margin-top:24px;padding-top:16px;border-top:1px solid rgba(255,255,255,0.04);">
      <p style="color:#3d3d3a;font-size:11px;text-align:center;margin:0;line-height:1.6;">
        You're receiving this because you signed up for ForgeCad Neo.<br>
        <a href="{settings.FRONTEND_URL}/unsubscribe?email={{{{email}}}}" style="color:#3d3d3a;text-decoration:underline;">Unsubscribe</a>
        &nbsp;&bull;&nbsp;
        <a href="{settings.FRONTEND_URL}" style="color:#3d3d3a;text-decoration:underline;">ForgeCad Neo</a>
        &nbsp;&bull;&nbsp;
        NeoCodeHub
      </p>
    </div>
  </div>
</body>
</html>"""


# ---------------------------------------------------------------------------
# Deduplication via EmailEvent model
# ---------------------------------------------------------------------------

def _already_sent(db: Session, user_id, email_type: str) -> bool:
    """Check if we already sent this email type to this user (via EmailEvent)."""
    return (
        db.query(EmailEvent)
        .filter(
            EmailEvent.user_id == user_id,
            EmailEvent.email_type == email_type,
        )
        .first()
        is not None
    )


def _log_sent(db: Session, user_id, email: str, email_type: str):
    """Record that we sent an automated retention email (via EmailEvent)."""
    variant = _pick_variant(str(user_id), email_type)
    event = EmailEvent(
        user_id=user_id,
        email_type=email_type,
        ab_variant=variant,
        status="sent",
        subject=SUBJECT_VARIANTS.get(email_type, {}).get(variant, ""),
        recipient_email=email,
    )
    db.add(event)


def _is_unsubscribed(email: str) -> bool:
    """Check unsubscribe list without requiring an active DB session parameter."""
    try:
        from app.core.database import SessionLocal
        db = SessionLocal()
        try:
            return db.query(EmailUnsubscribe).filter(
                EmailUnsubscribe.email == email
            ).first() is not None
        finally:
            db.close()
    except Exception:
        return False  # Fail open -- send the email if we can't check


async def _send_retention_email(
    email: str,
    name: str,
    subject: str,
    html_content: str,
    email_type: str,
    user_id: str,
) -> bool:
    """
    Send a retention email via Brevo.
    - reply-to goes to founder's personal Gmail
    - BCC to founder for awareness
    - Custom X-headers for tracking
    - Checks unsubscribe list before sending
    """
    if not settings.BREVO_API_KEY:
        logger.warning(f"BREVO_API_KEY not set -- skipping {email_type} email to {email}")
        return False

    # Respect unsubscribe preferences
    if _is_unsubscribed(email):
        logger.info(f"Skipping {email_type} email to {email} -- user unsubscribed")
        return False

    # Replace the {{email}} placeholder in unsubscribe link
    html_content = html_content.replace("{{email}}", email)

    payload = {
        "sender": {
            "name": "Abhishek from ForgeCad Neo",
            "email": settings.BREVO_FROM_EMAIL,
        },
        "to": [{"email": email, "name": name}],
        "bcc": [{"email": "abhisheksharma999r@gmail.com"}],
        "replyTo": {
            "email": "abhisheksharma999r@gmail.com",
            "name": "Abhishek Sharma",
        },
        "subject": subject,
        "htmlContent": html_content,
        "headers": {
            "X-FCN-Email-Type": email_type,
            "X-FCN-User-ID": str(user_id),
            "X-FCN-Variant": _pick_variant(str(user_id), email_type),
        },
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
            logger.info(f"Retention email [{email_type}] sent to {email} (variant={_pick_variant(str(user_id), email_type)})")
            return True
        else:
            logger.error(f"Brevo API error {resp.status_code} for [{email_type}] to {email}: {resp.text}")
            return False
    except Exception as e:
        logger.error(f"Failed to send [{email_type}] email to {email}: {e}")
        return False


# ===========================================================================
# EMAIL 1: Welcome Email
# ===========================================================================
# WHEN:    Immediately after email verification completes
# WHY:     Set expectations, create urgency around 3 free credits,
#          reduce time-to-first-generation (activation metric)
# TRIGGER: User.is_verified flips to True
# PSYCHOLOGY:
#   - Endowed progress effect (you already HAVE 3 credits)
#   - Specific next action (not vague "explore")
#   - Social proof hint (join engineers who...)
#   - Loss aversion (credits waiting to be used)
# ===========================================================================

async def send_welcome_email(user: User, db: Session) -> bool:
    """Send welcome email immediately after email verification."""
    name = user.full_name or user.username
    subject = _get_subject("welcome", str(user.id), name)

    credit_balance = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    credits = credit_balance.total_credits - credit_balance.used_credits if credit_balance else 3

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">Welcome to ForgeCad Neo, {name}.</p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        You now have <strong style="color:#e8a23e;">{credits} free AI generation credits</strong>.
        Each one turns a text description or hand-drawn sketch into production-ready 3D CAD code.
      </p>
    </div>

    <div style="margin-bottom:28px;padding:20px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.15);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 12px;">Try this right now (takes 30 seconds):</p>
      <ol style="color:#a8a8a3;font-size:13px;line-height:2;margin:0;padding-left:20px;">
        <li>Open your workspace</li>
        <li>Type: <code style="color:#e8a23e;background:rgba(232,162,62,0.1);padding:2px 6px;border-radius:4px;">"M8 hex bolt with 20mm thread length"</code></li>
        <li>Watch it generate a complete 3D model in seconds</li>
      </ol>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="{settings.FRONTEND_URL}/workspace"
         style="display:inline-block;padding:14px 40px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Open Your Workspace
      </a>
    </div>

    <p style="color:#a8a8a3;font-size:13px;line-height:1.7;">
      Most engineers start with a simple mechanical part to see how the AI handles
      dimensions and tolerances. From there, you can upload sketches, build assemblies,
      and export to STL/STEP.
    </p>

    <p style="color:#6b6b67;font-size:12px;margin-top:16px;">
      Have a specific use case in mind? Reply to this email and I will personally
      help you get the most out of your free credits.
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader=f"You have {credits} AI CAD generation credits waiting. Try your first model now."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="welcome",
        user_id=str(user.id),
    )


# ===========================================================================
# EMAIL 2: First Generation Follow-up
# ===========================================================================
# WHEN:    24 hours after first generation, IF user hasn't returned since
# WHY:     Capitalize on initial success, suggest next steps,
#          prevent single-session churn (biggest drop-off point)
# TRIGGER: CreditTransaction with type 'generation' count == 1
#          AND last_login < 20 hours ago
# PSYCHOLOGY:
#   - Competence reinforcement ("you built something real")
#   - Curiosity gap (show what's possible next)
#   - Concrete suggestions (not abstract)
#   - Remaining credits as finite resource
# ===========================================================================

async def send_first_generation_followup(user: User, db: Session) -> bool:
    """Send follow-up 24h after user's first generation if they haven't returned."""
    name = user.full_name or user.username

    credit_balance = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    remaining = (credit_balance.total_credits - credit_balance.used_credits) if credit_balance else 0

    subject = _get_subject("first_generation", str(user.id), name)

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">Your first model looked great, {name}.</p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        You successfully generated your first 3D model with ForgeCad Neo.
        You still have <strong style="color:#e8a23e;">{remaining} credit{"s" if remaining != 1 else ""}</strong> remaining
        -- here are some ideas to make the most of them.
      </p>
    </div>

    <div style="margin-bottom:28px;padding:20px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 16px;">Popular next steps:</p>

      <div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid rgba(255,255,255,0.04);">
        <p style="color:#e8a23e;font-size:13px;font-weight:600;margin:0 0 4px;">Refine your model with chat</p>
        <p style="color:#6b6b67;font-size:12px;margin:0;line-height:1.5;">
          Ask the AI to adjust dimensions, add fillets, or change material properties. Pro users get 5 free refinements per session.
        </p>
      </div>

      <div style="margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid rgba(255,255,255,0.04);">
        <p style="color:#e8a23e;font-size:13px;font-weight:600;margin:0 0 4px;">Upload a hand-drawn sketch</p>
        <p style="color:#6b6b67;font-size:12px;margin:0;line-height:1.5;">
          Photograph a napkin sketch or whiteboard drawing and let AI convert it to parametric CAD.
        </p>
      </div>

      <div>
        <p style="color:#e8a23e;font-size:13px;font-weight:600;margin:0 0 4px;">Build a multi-part assembly</p>
        <p style="color:#6b6b67;font-size:12px;margin:0;line-height:1.5;">
          Describe an assembly and get individually renderable parts with LEGO-style instructions.
        </p>
      </div>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="{settings.FRONTEND_URL}/workspace"
         style="display:inline-block;padding:14px 40px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Continue Building
      </a>
    </div>

    <p style="color:#6b6b67;font-size:12px;">
      Working on something specific? Reply with what you're trying to build and I will
      suggest the best way to prompt the AI for your use case.
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader=f"You have {remaining} credits left. Here are 3 things engineers build next."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="first_generation",
        user_id=str(user.id),
    )


# ===========================================================================
# EMAIL 3: Credits Remaining Reminder + Feedback Incentive
# ===========================================================================
# WHEN:    48 hours of inactivity when user has 1-2 unused credits
# WHY:     Loss aversion -- "your credits are sitting unused"
#          Creates urgency without being pushy
#          ADDED: Offer a full week of free generation (7 bonus credits) for feedback
# TRIGGER: UserCredit.remaining > 0 AND user.last_login < 48h ago
#          AND user has at least 1 generation (not a dead signup)
# PSYCHOLOGY:
#   - Loss aversion (strongest motivator in behavioral economics)
#   - Reciprocity (offer free credits for feedback)
#   - Sunk cost reframe ("you already earned these")
#   - Specific time reference ("it's been a couple of days")
#   - Single clear CTA + secondary feedback CTA
# ===========================================================================

async def send_credits_remaining_reminder(user: User, db: Session) -> bool:
    """Remind user they have unused credits after 48h of inactivity.
    Includes offer: reply with feedback to get a full week of free generation (7 credits)."""
    name = user.full_name or user.username

    credit_balance = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    remaining = (credit_balance.total_credits - credit_balance.used_credits) if credit_balance else 0

    if remaining <= 0:
        return False  # No credits to remind about

    subject = _get_subject("credits_remaining", str(user.id), name, credits=remaining)

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">
        Quick heads up, {name}.
      </p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        You have <strong style="color:#e8a23e;">{remaining} unused AI generation credit{"s" if remaining != 1 else ""}</strong>
        sitting in your ForgeCad Neo account. Each one represents a full 3D model from
        a single text description or sketch upload.
      </p>
    </div>

    <div style="text-align:center;margin-bottom:28px;padding:28px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.15);border-radius:12px;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Credits remaining</p>
      <p style="color:#e8a23e;font-size:48px;font-weight:800;margin:0;">{remaining}</p>
      <p style="color:#6b6b67;font-size:12px;margin:8px 0 0;">of {credit_balance.total_credits if credit_balance else 3} total</p>
    </div>

    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:24px;">
      Not sure what to generate? Here are prompts that work really well:
    </p>

    <div style="margin-bottom:24px;padding:16px;background:rgba(255,255,255,0.03);border-radius:8px;font-family:'Courier New',monospace;">
      <p style="color:#e8a23e;font-size:12px;margin:0 0 8px;">"Planetary gear set with sun gear, 3 planets, and ring gear"</p>
      <p style="color:#e8a23e;font-size:12px;margin:0 0 8px;">"Raspberry Pi 4 case with ventilation slots and SD card access"</p>
      <p style="color:#e8a23e;font-size:12px;margin:0;">"Dovetail joint box with sliding lid, 100mm x 60mm x 40mm"</p>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{settings.FRONTEND_URL}/workspace"
         style="display:inline-block;padding:14px 40px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Use Your Credits
      </a>
    </div>

    <!-- Feedback incentive: full week of free generation -->
    <div style="margin-bottom:24px;padding:24px;background:rgba(76,175,80,0.06);border:1px solid rgba(76,175,80,0.15);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 8px;">
        Your feedback = a full week of free generation
      </p>
      <p style="color:#a8a8a3;font-size:13px;line-height:1.7;margin:0 0 12px;">
        I am building ForgeCad Neo for engineers like you, and your input is incredibly valuable.
        Reply to this email with any feedback -- what worked, what didn't, what you wish existed --
        and I will personally add <strong style="color:#4CAF50;">7 bonus generation credits</strong>
        to your account. That is a full week of free AI CAD generation, on me.
      </p>
      <p style="color:#6b6b67;font-size:12px;margin:0;">
        Even a one-liner helps. No form to fill, just hit reply.
      </p>
    </div>

    <p style="color:#6b6b67;font-size:12px;">
      If something didn't work the way you expected last time, just reply and
      tell me -- I will fix it personally. You can also reach me directly at
      <a href="mailto:abhisheksharma999r@gmail.com" style="color:#e8a23e;text-decoration:none;">abhisheksharma999r@gmail.com</a>.
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader=f"You have {remaining} AI generation credits unused. Reply with feedback for 7 bonus credits."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="credits_remaining",
        user_id=str(user.id),
    )


# ===========================================================================
# EMAIL 4: All Credits Used (Upgrade + Feedback Incentive)
# ===========================================================================
# WHEN:    1 hour after user exhausts all free credits
# WHY:     User is at peak engagement (just hit the wall), highest
#          conversion intent moment in the entire lifecycle
# TRIGGER: UserCredit.remaining hits 0 AND tier == 'free'
# ENHANCED:
#   - Offer free credits (5) for providing feedback
#   - Mention founding-member discount (personal offer via reply)
#   - Anchoring (Pro at Rs 133/day = less than a coffee)
#   - Social proof (engineers who upgrade...)
#   - Loss aversion (your models are saved, but you can't create new ones)
# ===========================================================================

async def send_credits_exhausted_email(user: User, db: Session) -> bool:
    """Send upgrade nudge + feedback credit offer when free credits are exhausted."""
    name = user.full_name or user.username
    subject = _get_subject("credits_exhausted", str(user.id), name)

    # Count how many generations (AI + drawings) they made
    gen_count = (
        db.query(CreditTransaction)
        .filter(
            CreditTransaction.user_id == user.id,
            CreditTransaction.transaction_type.in_(_ACTIVITY_TX_TYPES),
        )
        .count()
    )

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">
        You used all {gen_count} generations, {name}. That tells me something.
      </p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        Most people who sign up never use a single credit. You used all of them.
        That means either you found real value in AI-generated CAD, or you were
        really bored today. I am guessing it's the first one.
      </p>
    </div>

    <div style="margin-bottom:28px;">
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0 0 20px;">
        Here is what unlocks when you go Pro:
      </p>

      <!-- Pro tier card -->
      <div style="margin-bottom:16px;padding:24px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.2);border-radius:12px;">
        <div style="margin-bottom:16px;">
          <span style="color:#e8a23e;font-size:16px;font-weight:700;">Pro Plan</span>
          <span style="color:#fafaf9;font-size:14px;font-weight:600;float:right;">Rs 3,999/mo</span>
        </div>
        <ul style="color:#a8a8a3;font-size:13px;line-height:2;margin:0;padding-left:20px;">
          <li><strong style="color:#fafaf9;">50 AI generations</strong> per month (Rs 80/model)</li>
          <li><strong style="color:#fafaf9;">5 free refinements</strong> per session (chat-based editing)</li>
          <li>Higher rate limits (30 req/min vs 10)</li>
          <li>Priority model queue</li>
        </ul>
        <p style="color:#6b6b67;font-size:12px;margin:12px 0 0;">
          That's Rs 133/day -- less than a chai and samosa.
        </p>
      </div>

      <!-- Enterprise mention -->
      <div style="padding:16px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;">
        <p style="color:#a8a8a3;font-size:13px;margin:0;">
          <strong style="color:#fafaf9;">Need more?</strong>
          Enterprise gives you 200 generations + unlimited refinements for Rs 11,999/mo.
          Great for teams.
        </p>
      </div>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{settings.FRONTEND_URL}/pricing"
         style="display:inline-block;padding:14px 40px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        View Plans & Upgrade
      </a>
    </div>

    <!-- Feedback incentive: free credits + founding member discount -->
    <div style="margin-bottom:24px;padding:24px;background:rgba(76,175,80,0.06);border:1px solid rgba(76,175,80,0.15);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 8px;">
        Not ready to upgrade? Your feedback is worth credits.
      </p>
      <p style="color:#a8a8a3;font-size:13px;line-height:1.7;margin:0 0 12px;">
        I genuinely want to know what you think. Reply with your honest feedback about
        ForgeCad Neo -- what worked, what frustrated you, what you wish it could do --
        and I will add <strong style="color:#4CAF50;">5 bonus generation credits</strong>
        to your account. No strings, no form to fill.
      </p>
      <p style="color:#a8a8a3;font-size:13px;line-height:1.7;margin:0;">
        Also, since you are one of our early users, I can offer you a
        <strong style="color:#e8a23e;">special founding-member discount</strong> on Pro.
        Just reply and ask -- I will set it up personally.
      </p>
    </div>

    <p style="color:#6b6b67;font-size:12px;">
      Your existing models and projects are saved. You can view them anytime.
      For any questions, reach me directly at
      <a href="mailto:abhisheksharma999r@gmail.com" style="color:#e8a23e;text-decoration:none;">abhisheksharma999r@gmail.com</a>.
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader=f"You used all {gen_count} free credits. Reply with feedback for 5 bonus credits + a special discount."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="credits_exhausted",
        user_id=str(user.id),
    )


# ===========================================================================
# EMAIL 5: Feedback Request (with incentive)
# ===========================================================================
# WHEN:    Day 7 after signup
# WHY:     User has had enough time to form an opinion; early enough
#          that the experience is still fresh
# TRIGGER: user.created_at + 7 days
# INCENTIVE: 3 bonus credits for replying (manual grant on reply)
# PSYCHOLOGY:
#   - Reciprocity (giving credits first or promising them)
#   - Identity ("as an engineer, your opinion matters")
#   - Specificity (3 targeted questions, not "give us feedback")
#   - Low friction ("even a one-liner helps")
#   - Founder personal touch (direct reply)
# ===========================================================================

async def send_feedback_request_email(user: User, db: Session) -> bool:
    """Send feedback request on Day 7 with bonus credit incentive."""
    name = user.full_name or user.username
    subject = _get_subject("feedback_request", str(user.id), name)

    credit_balance = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    remaining = (credit_balance.total_credits - credit_balance.used_credits) if credit_balance else 0
    used = credit_balance.used_credits if credit_balance else 0

    # Personalize based on usage
    if used == 0:
        usage_line = "I noticed you haven't tried a generation yet. I'd love to understand why -- was something unclear, or did you just not have time?"
    elif used < 3:
        usage_line = f"You've generated {used} model{'s' if used != 1 else ''} so far. I'd love to hear what worked and what didn't."
    else:
        usage_line = f"You've been active with {used} generations -- that's great. Your perspective on what to improve means a lot."

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">
        {name}, got 2 minutes?
      </p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        You've been on ForgeCad Neo for about a week now. {usage_line}
      </p>
    </div>

    <div style="margin-bottom:24px;padding:20px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 12px;">I'd appreciate your take on any of these:</p>
      <ol style="color:#a8a8a3;font-size:13px;line-height:2.2;margin:0;padding-left:20px;">
        <li>What's the <strong style="color:#fafaf9;">one thing</strong> that would make ForgeCad Neo significantly more useful for your work?</li>
        <li>Was anything <strong style="color:#fafaf9;">confusing or frustrating</strong> in your experience?</li>
        <li>What CAD-related task do you wish AI could handle that it currently doesn't?</li>
      </ol>
    </div>

    <!-- Incentive -->
    <div style="margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.15);border-radius:12px;text-align:center;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Your thank-you reward</p>
      <p style="color:#e8a23e;font-size:42px;font-weight:800;margin:0;">+3</p>
      <p style="color:#a8a8a3;font-size:14px;margin:8px 0 0;">free generation credits</p>
      <p style="color:#6b6b67;font-size:12px;margin:8px 0 0;">
        Reply to this email with any feedback and I will add them to your account within 24 hours.
      </p>
    </div>

    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:8px;">
      Even a one-line reply helps. Your feedback directly shapes what I build next.
    </p>

    <p style="color:#6b6b67;font-size:12px;">
      Current balance: {remaining} credit{"s" if remaining != 1 else ""}
      {" | " + user.subscription_tier.capitalize() + " tier" if user.subscription_tier else ""}
      &nbsp;|&nbsp; Reach me: <a href="mailto:abhisheksharma999r@gmail.com" style="color:#e8a23e;text-decoration:none;">abhisheksharma999r@gmail.com</a>
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader="Quick feedback request + 3 bonus credits as a thank-you."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="feedback_request",
        user_id=str(user.id),
    )


# ===========================================================================
# EMAIL 6: Win-Back (dormant users who used credits but never upgraded)
# ===========================================================================
# WHEN:    14+ days after signup, user has used all free credits, never
#          upgraded, and hasn't logged in for 10+ days
# WHY:     Last chance to re-engage before the user is lost forever.
#          Strongest incentive (5 free credits) + personal discount offer.
# TRIGGER: hours_since_signup >= 336 (14 days)
#          AND tier == 'free'
#          AND used > 0
#          AND hours_since_login >= 240 (10 days)
# PSYCHOLOGY:
#   - Personal accountability ("I wanted to check in personally")
#   - Reciprocity (giving credits upfront)
#   - Exclusivity ("founding member" language)
#   - Low friction (just reply)
#   - FOMO ("our early users shape what gets built")
# ===========================================================================

async def send_win_back_email(user: User, db: Session) -> bool:
    """Send win-back email to dormant users with free credits + discount offer."""
    name = user.full_name or user.username
    subject = _get_subject("win_back", str(user.id), name)

    credit_balance = db.query(UserCredit).filter(UserCredit.user_id == user.id).first()
    remaining = (credit_balance.total_credits - credit_balance.used_credits) if credit_balance else 0
    used = credit_balance.used_credits if credit_balance else 0

    # Count their generations (AI + drawings)
    gen_count = (
        db.query(CreditTransaction)
        .filter(
            CreditTransaction.user_id == user.id,
            CreditTransaction.transaction_type.in_(_ACTIVITY_TX_TYPES),
        )
        .count()
    )

    # Personalize based on usage
    if remaining > 0:
        status_line = f"You still have <strong style=\"color:#e8a23e;\">{remaining} unused credit{'s' if remaining != 1 else ''}</strong> in your account."
    elif gen_count > 0:
        status_line = f"You generated {gen_count} model{'s' if gen_count != 1 else ''} with us -- that tells me you saw value in what we're building."
    else:
        status_line = "We'd love to understand what held you back from trying your first generation."

    inner = f"""
    <div style="margin-bottom:28px;">
      <p style="color:#fafaf9;font-size:20px;font-weight:700;margin:0 0 8px;">
        {name}, just checking in.
      </p>
      <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin:0;">
        It's been a while since you used ForgeCad Neo and I wanted to reach out
        personally. {status_line}
      </p>
    </div>

    <p style="color:#a8a8a3;font-size:14px;line-height:1.7;margin-bottom:24px;">
      Since you last visited, we've shipped several improvements based on early user feedback --
      better assembly generation, improved dimension accuracy, and faster model rendering.
      I'd love for you to see how far we've come.
    </p>

    <!-- Free credits offer -->
    <div style="margin-bottom:28px;padding:24px;background:rgba(232,162,62,0.06);border:1px solid rgba(232,162,62,0.15);border-radius:12px;text-align:center;">
      <p style="color:#6b6b67;font-size:12px;margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Welcome back gift</p>
      <p style="color:#e8a23e;font-size:48px;font-weight:800;margin:0;">+5</p>
      <p style="color:#a8a8a3;font-size:14px;margin:8px 0 0;">free generation credits</p>
      <p style="color:#6b6b67;font-size:12px;margin:12px 0 0;">
        Reply to this email with any feedback -- even just "it was confusing" or
        "I loved it but ran out of credits" -- and I will add 5 credits to your account
        within 24 hours. No form, no survey.
      </p>
    </div>

    <div style="text-align:center;margin-bottom:28px;">
      <a href="{settings.FRONTEND_URL}/workspace"
         style="display:inline-block;padding:14px 40px;background:#e8a23e;color:#050506;text-decoration:none;border-radius:12px;font-weight:700;font-size:14px;">
        Open Your Workspace
      </a>
    </div>

    <!-- Founding member discount -->
    <div style="margin-bottom:24px;padding:20px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:12px;">
      <p style="color:#fafaf9;font-size:14px;font-weight:600;margin:0 0 8px;">
        Founding member offer
      </p>
      <p style="color:#a8a8a3;font-size:13px;line-height:1.7;margin:0;">
        As one of our earliest users, you helped shape ForgeCad Neo. If you're interested
        in the Pro plan (50 generations/month), reply and I will personally set you up
        with a <strong style="color:#e8a23e;">special founding-member discount</strong>
        that we don't offer publicly. You've earned it.
      </p>
    </div>

    <p style="color:#6b6b67;font-size:12px;">
      If ForgeCad Neo didn't work for your use case, I would genuinely appreciate
      knowing why. It helps me build something better. Reach me at
      <a href="mailto:abhisheksharma999r@gmail.com" style="color:#e8a23e;text-decoration:none;">abhisheksharma999r@gmail.com</a>.
    </p>"""

    html = _founder_style_wrapper(
        inner,
        preheader=f"5 free credits + a founding-member discount inside. I'd love your feedback, {name}."
    )

    return await _send_retention_email(
        email=user.email,
        name=name,
        subject=subject,
        html_content=html,
        email_type="win_back",
        user_id=str(user.id),
    )


# ===========================================================================
# Batch processor: Runs as a background scheduled task (every hour)
# ===========================================================================

async def process_retention_emails(db: Session) -> dict:
    """
    Main entry point for the retention email scheduler.
    Runs every hour via background task. Checks all users against trigger
    conditions and sends the appropriate emails.

    Returns a summary dict of what was sent.
    """
    now = datetime.utcnow()
    summary = {
        "welcome": 0,
        "first_generation": 0,
        "credits_remaining": 0,
        "credits_exhausted": 0,
        "feedback_request": 0,
        "win_back": 0,
        "errors": 0,
    }

    # Query all active, verified users
    users = (
        db.query(User, UserCredit)
        .outerjoin(UserCredit, User.id == UserCredit.user_id)
        .filter(User.is_active == True, User.is_verified == True)
        .filter(User.role == "member")  # Skip admins
        .all()
    )

    for user, credit in users:
        try:
            remaining = (credit.total_credits - credit.used_credits) if credit else 0
            used = credit.used_credits if credit else 0
            tier = user.subscription_tier or "free"
            hours_since_signup = (now - user.created_at.replace(tzinfo=None)).total_seconds() / 3600 if user.created_at else 0
            hours_since_login = (now - user.last_login.replace(tzinfo=None)).total_seconds() / 3600 if user.last_login else 9999

            # --- EMAIL 1: Welcome (within 2 hours of signup, not yet sent) ---
            if hours_since_signup < 2 and not _already_sent(db, user.id, "welcome"):
                success = await send_welcome_email(user, db)
                if success:
                    _log_sent(db, user.id, user.email, "welcome")
                    summary["welcome"] += 1

            # --- EMAIL 2: First generation follow-up (24h after first gen, inactive 20h+) ---
            elif (
                used == 1
                and hours_since_login >= 20
                and not _already_sent(db, user.id, "first_generation")
            ):
                # Verify the first activity (generation or drawing) happened 20-72h ago
                first_gen = (
                    db.query(CreditTransaction)
                    .filter(
                        CreditTransaction.user_id == user.id,
                        CreditTransaction.transaction_type.in_(_ACTIVITY_TX_TYPES),
                    )
                    .order_by(CreditTransaction.created_at.asc())
                    .first()
                )
                if first_gen:
                    hours_since_gen = (now - first_gen.created_at.replace(tzinfo=None)).total_seconds() / 3600
                    if 20 <= hours_since_gen <= 72:
                        success = await send_first_generation_followup(user, db)
                        if success:
                            _log_sent(db, user.id, user.email, "first_generation")
                            summary["first_generation"] += 1

            # --- EMAIL 3: Credits remaining (48h inactive, has credits, has used at least 1) ---
            elif (
                remaining > 0
                and used > 0
                and hours_since_login >= 48
                and tier == "free"
                and not _already_sent(db, user.id, "credits_remaining")
            ):
                success = await send_credits_remaining_reminder(user, db)
                if success:
                    _log_sent(db, user.id, user.email, "credits_remaining")
                    summary["credits_remaining"] += 1

            # --- EMAIL 4: Credits exhausted (free tier, 0 remaining, sent 1h+ after last gen) ---
            elif (
                remaining <= 0
                and used > 0
                and tier == "free"
                and not _already_sent(db, user.id, "credits_exhausted")
            ):
                # Check when they last used the product (generation or drawing)
                last_gen = (
                    db.query(CreditTransaction)
                    .filter(
                        CreditTransaction.user_id == user.id,
                        CreditTransaction.transaction_type.in_(_ACTIVITY_TX_TYPES),
                    )
                    .order_by(CreditTransaction.created_at.desc())
                    .first()
                )
                if last_gen:
                    hours_since_last = (now - last_gen.created_at.replace(tzinfo=None)).total_seconds() / 3600
                    if hours_since_last >= 1:
                        success = await send_credits_exhausted_email(user, db)
                        if success:
                            _log_sent(db, user.id, user.email, "credits_exhausted")
                            summary["credits_exhausted"] += 1

            # --- EMAIL 5: Feedback request (Day 7-10, any activity level) ---
            if (
                hours_since_signup >= 168  # 7 days
                and hours_since_signup <= 240  # Within 10 days (don't send too late)
                and not _already_sent(db, user.id, "feedback_request")
            ):
                success = await send_feedback_request_email(user, db)
                if success:
                    _log_sent(db, user.id, user.email, "feedback_request")
                    summary["feedback_request"] += 1

            # --- EMAIL 6: Win-back (Day 14+, free tier, used credits, dormant 10+ days) ---
            if (
                hours_since_signup >= 336  # 14 days
                and hours_since_signup <= 720  # Within 30 days (don't email ancient users)
                and tier == "free"
                and used > 0
                and hours_since_login >= 240  # 10 days inactive
                and not _already_sent(db, user.id, "win_back")
            ):
                success = await send_win_back_email(user, db)
                if success:
                    _log_sent(db, user.id, user.email, "win_back")
                    summary["win_back"] += 1

        except Exception as e:
            logger.error(f"Error processing retention emails for user {user.id}: {e}")
            summary["errors"] += 1

    db.commit()
    logger.info(f"Retention email batch complete: {summary}")
    return summary
