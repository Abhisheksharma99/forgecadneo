"""
Configuration management for ForgeCadNeo backend.
Handles API keys, model settings, and feature flags.
"""
from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    """Application settings with environment variable loading"""

    # OpenAI API Configuration
    openai_api_key: Optional[str] = None
    anthropic_api_key: Optional[str] = None

    # AI Vision Model Settings
    ai_vision_model: str = "gpt-5.4-mini"  # gpt-5.4-mini, gpt-5.5, claude-sonnet-4.6
    ai_vision_detail: str = "high"  # low, high, auto
    ai_temperature: float = 0.1  # Low temperature for precise extraction
    ai_max_tokens: int = 16000  # Set to 0 for no limit (or 16384 for gpt-4o-mini max)
    ai_timeout: int = 300  # Timeout in seconds per agent call

    # Feature Flags
    enable_ai_vision: bool = False
    fallback_to_tesseract: bool = True

    # Confidence Thresholds
    min_confidence_threshold: float = 0.7
    require_human_review_below: float = 0.85

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


# Global settings instance
settings = Settings()


def is_ai_vision_available() -> bool:
    """Check if AI vision extraction is configured and available"""
    return settings.enable_ai_vision and settings.openai_api_key is not None
