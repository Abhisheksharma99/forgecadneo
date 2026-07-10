"""
Application configuration using Pydantic Settings
Loads from environment variables and .env file
"""
from typing import List
from urllib.parse import urlparse
from pydantic_settings import BaseSettings
from pydantic import PostgresDsn, field_validator
import os


class Settings(BaseSettings):
    """Application settings"""

    # Database
    DATABASE_URL: str = "postgresql://forgecad_user:forgecad_password_change_in_production@localhost:5432/forgecad"

    # JWT
    JWT_SECRET_KEY: str = "your-super-secret-jwt-key-change-this-in-production-min-32-chars-long"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60  # 1 hour
    REFRESH_TOKEN_EXPIRE_DAYS: int = 1  # 1 day

    # Cookie settings for secure token storage
    COOKIE_DOMAIN: str = ""  # Empty = use request domain
    COOKIE_SECURE: bool = False  # Set to True in production with HTTPS
    COOKIE_SAMESITE: str = "lax"  # "strict", "lax", or "none"

    # AI / OpenRouter (primary - all models through one API)
    OPENROUTER_API_KEY: str = ""

    # Direct API keys (fallback, optional)
    OPENAI_API_KEY: str = ""
    GOOGLE_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""

    # Default AI model
    DEFAULT_AI_MODEL: str = "claude-sonnet-4.6"

    # ZeptoMail (legacy — kept for recruitment platform compatibility)
    ZEPTOMAIL_API_KEY: str = ""
    ZEPTOMAIL_FROM_EMAIL: str = "noreply@neocodehub.com"
    ZEPTOMAIL_SENDER_NAME: str = "ForgeCad Neo"

    # Brevo (primary email provider)
    BREVO_API_KEY: str = ""
    BREVO_FROM_EMAIL: str = "noreply@neocodehub.com"
    BREVO_FROM_NAME: str = "ForgeCad Neo"

    # Frontend URL (for verification links)
    FRONTEND_URL: str = "http://localhost:5173"

    # Email verification
    VERIFICATION_TOKEN_EXPIRE_HOURS: int = 24

    # Application
    ENVIRONMENT: str = "development"
    BACKEND_CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:3001", "http://localhost:5173"]

    # File Storage
    UPLOAD_DIR: str = "/tmp/forgecad_uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # Rate Limiting — shared Redis backend (PERF.6)
    # If unset, each uvicorn worker maintains its own in-process counter (limits not shared)
    REDIS_URL: str = ""  # e.g. redis://redis:6379/0

    RATE_LIMIT_AUTH: str = "5/minute"
    RATE_LIMIT_FREE: str = "10/minute"
    RATE_LIMIT_PRO: str = "30/minute"
    RATE_LIMIT_ENTERPRISE: str = "100/minute"
    RATE_LIMIT_GLOBAL: str = "200/minute"

    # Geofencing
    GEOIP_DB_PATH: str = "data/GeoLite2-Country.mmdb"

    # Account Security
    ACCOUNT_LOCKOUT_THRESHOLD: int = 5
    ACCOUNT_LOCKOUT_DURATION_MINUTES: int = 30
    PASSWORD_MIN_LENGTH: int = 8

    # Cashfree Payment Gateway
    CASHFREE_APP_ID: str = ""
    CASHFREE_SECRET_KEY: str = ""
    CASHFREE_ENV: str = "TEST"  # "TEST" or "PRODUCTION"
    CASHFREE_TEST_APP_ID: str = ""
    CASHFREE_TEST_SECRET_KEY: str = ""
    CASHFREE_PROD_APP_ID: str = ""
    CASHFREE_PROD_SECRET_KEY: str = ""
    ADMIN_PAYMENT_PROBE_AMOUNT_PAISE: int = 100
    ALLOW_ADMIN_PAYMENT_PROBE_IN_PRODUCTION: bool = False

    # Backend URL (used for webhook callbacks; if empty, derived from FRONTEND_URL)
    BACKEND_URL: str = ""

    # Free-model routing (P7)
    # Set ENABLE_FREE_MODELS=1 to route requests through OpenRouter :free variants.
    # Requires a one-time $10 OpenRouter credit purchase to unlock 1,000 free req/day
    # (vs 50) and 20 RPM cap. After purchasing, go to openrouter.ai/settings →
    # "Privacy" and disable "Allow providers to train on my data" for free endpoints.
    ENABLE_FREE_MODELS: bool = False
    # JSON dict of ordered model chains per task type. Slugs are OpenRouter model IDs.
    # Unknown or unavailable slugs are skipped automatically (free slugs rotate).
    # Example: {"code_gen": ["qwen/qwen3-coder:free", "deepseek/deepseek-v4-flash"],
    #           "vision":   ["nvidia/nemotron-nano-12b-v2-vl:free", "qwen/qwen3-vl-30b-a3b-instruct"]}
    FREE_MODEL_ROUTING: str = ""

    # Admin Notifications
    ADMIN_NOTIFICATION_EMAIL: str = "abhisheksharma999r@gmail.com"

    # Super Admin (replaces hardcoded admin)
    SUPER_ADMIN_EMAIL: str = ""
    SUPER_ADMIN_PASSWORD: str = ""

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            import json
            return json.loads(v)
        return v

    class Config:
        env_file = ".env"
        case_sensitive = True
        extra = "ignore"  # Ignore extra fields from .env


# Global settings instance
settings = Settings()

# Ensure upload directory exists
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)


def validate_payment_configuration() -> list[str]:
    """
    Return payment configuration warnings/errors that should be surfaced at startup.
    """
    issues: list[str] = []

    if settings.CASHFREE_ENV != "PRODUCTION":
        return issues

    frontend = (settings.FRONTEND_URL or "").strip()
    backend = (settings.BACKEND_URL or "").strip()

    if not frontend.startswith("https://"):
        issues.append("FRONTEND_URL should be an https URL when CASHFREE_ENV=PRODUCTION")

    if not backend.startswith("https://"):
        issues.append("BACKEND_URL should be an https URL when CASHFREE_ENV=PRODUCTION")

    if not settings.CASHFREE_PROD_APP_ID and not settings.CASHFREE_APP_ID:
        issues.append("Production Cashfree app id is missing")

    if not settings.CASHFREE_PROD_SECRET_KEY and not settings.CASHFREE_SECRET_KEY:
        issues.append("Production Cashfree secret key is missing")

    if settings.ADMIN_PAYMENT_PROBE_AMOUNT_PAISE != 100 and settings.ALLOW_ADMIN_PAYMENT_PROBE_IN_PRODUCTION:
        issues.append("Admin payment probe is enabled in production with a non-₹1 amount")

    if backend.startswith("https://"):
        parsed = urlparse(backend)
        if not parsed.netloc:
            issues.append("BACKEND_URL is not a valid public https URL")

    return issues
