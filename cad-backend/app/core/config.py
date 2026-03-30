"""
Application configuration using Pydantic Settings
Loads from environment variables and .env file
"""
from typing import List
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

    # Rate Limiting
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

    # Backend URL (used for webhook callbacks; if empty, derived from FRONTEND_URL)
    BACKEND_URL: str = ""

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
