"""
Multi-Model LLM Client - OpenRouter-First Architecture

Uses OpenRouter as unified gateway for ALL models:
- Anthropic Claude Opus 4.7 (frontier reasoning)
- Anthropic Claude Sonnet 4.6 (best balance)
- OpenAI GPT-5.5 (frontier)
- Google Gemini 3.1 Pro (frontier)
- OpenAI GPT-5.4 Mini (fast/cheap)
- Google Gemini 3 Flash (fast/cheap)

Falls back to direct API calls if OpenRouter is unavailable.
"""

import os
import json
import base64
import httpx
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

# OpenRouter configuration
OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_TITLE_MODEL = "openai/gpt-5.4-mini"


class ModelProvider(Enum):
    OPENROUTER = "openrouter"
    OPENAI = "openai"
    GOOGLE = "google"
    ANTHROPIC = "anthropic"


@dataclass
class ModelConfig:
    id: str                    # OpenRouter model ID (e.g. "google/gemini-3.1-pro-preview")
    name: str                  # Display name
    provider: ModelProvider = ModelProvider.OPENROUTER
    supports_vision: bool = True
    supports_tools: bool = True
    supports_thinking: bool = False
    max_tokens: int = 16000


# Available models - matches NeoCad's model list via OpenRouter
AVAILABLE_MODELS: Dict[str, ModelConfig] = {
    # Frontier models (thinking-capable, highest quality)
    "claude-opus-4.7": ModelConfig(
        id="anthropic/claude-opus-4.7",
        name="Claude Opus 4.7",
        supports_thinking=True,
        max_tokens=16000,
    ),
    "claude-sonnet-4.6": ModelConfig(
        id="anthropic/claude-sonnet-4.6",
        name="Claude Sonnet 4.6",
        supports_thinking=True,
        max_tokens=16000,
    ),
    "gpt-5.5": ModelConfig(
        id="openai/gpt-5.5",
        name="GPT-5.5",
        supports_thinking=True,
        max_tokens=16000,
    ),
    "gemini-3.1-pro": ModelConfig(
        id="google/gemini-3.1-pro-preview",
        name="Gemini 3.1 Pro",
        supports_thinking=True,
        max_tokens=16000,
    ),
    # Fast/cheap models (high throughput, lower cost)
    "gpt-5.4-mini": ModelConfig(
        id="openai/gpt-5.4-mini",
        name="GPT-5.4 Mini",
        max_tokens=8192,
    ),
    "gemini-3-flash": ModelConfig(
        id="google/gemini-3-flash-preview",
        name="Gemini 3 Flash",
        supports_thinking=True,
        max_tokens=8192,
    ),
}

# Default model
DEFAULT_MODEL = "claude-sonnet-4.6"


def get_openrouter_key() -> str:
    key = os.getenv("OPENROUTER_API_KEY", "")
    if not key:
        raise ValueError(
            "OPENROUTER_API_KEY not set. Get one at https://openrouter.ai/keys"
        )
    return key


def get_available_models() -> List[Dict[str, Any]]:
    """Get list of available models for frontend"""
    has_openrouter = bool(os.getenv("OPENROUTER_API_KEY"))
    models = []
    for key, config in AVAILABLE_MODELS.items():
        models.append({
            "id": key,
            "name": config.name,
            "provider": "openrouter",
            "available": has_openrouter,
            "supports_vision": config.supports_vision,
            "supports_thinking": config.supports_thinking,
        })
    return models


def get_default_model() -> str:
    default = os.getenv("DEFAULT_AI_MODEL", DEFAULT_MODEL)
    if default in AVAILABLE_MODELS:
        return default
    return DEFAULT_MODEL


def get_model_config(model_key: str) -> ModelConfig:
    if model_key in AVAILABLE_MODELS:
        return AVAILABLE_MODELS[model_key]
    # Try matching by OpenRouter ID directly
    for key, config in AVAILABLE_MODELS.items():
        if config.id == model_key:
            return config
    raise ValueError(f"Unknown model: {model_key}. Available: {list(AVAILABLE_MODELS.keys())}")


def _convert_pdf_to_png(pdf_path: str) -> str:
    """Convert first page of a PDF to a PNG image. Returns path to the PNG."""
    try:
        import fitz  # pymupdf
    except ImportError:
        raise ValueError(
            "PDF support requires pymupdf. Install it with: pip install pymupdf"
        )

    doc = fitz.open(pdf_path)
    page = doc[0]
    # Render at 2x resolution for engineering drawing clarity
    # Cap at 4000px on longest side to avoid oversized images
    zoom = 2
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
    if max(pix.width, pix.height) > 4000:
        scale = 4000 / max(pix.width, pix.height)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom * scale, zoom * scale))
    png_path = pdf_path.rsplit(".", 1)[0] + ".png"
    pix.save(png_path)
    doc.close()
    print(f"[PDF] Converted {pdf_path} → {png_path} ({pix.width}x{pix.height})")
    return png_path


def encode_image(image_path: str) -> tuple:
    """Encode image to base64 and get media type. Converts PDFs to PNG first."""
    ext = Path(image_path).suffix.lower()

    # Convert PDF to PNG before encoding
    if ext == ".pdf":
        image_path = _convert_pdf_to_png(image_path)
        ext = ".png"

    media_types = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
    }
    media_type = media_types.get(ext, "image/png")
    with open(image_path, "rb") as f:
        image_data = base64.standard_b64encode(f.read()).decode("utf-8")
    return image_data, media_type


def openrouter_chat(
    model_key: str,
    messages: List[Dict[str, Any]],
    tools: Optional[List[Dict[str, Any]]] = None,
    stream: bool = False,
    thinking: bool = False,
    max_tokens: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Call OpenRouter API (non-streaming).
    Returns the full response JSON.
    """
    config = get_model_config(model_key)
    api_key = get_openrouter_key()

    body: Dict[str, Any] = {
        "model": config.id,
        "messages": messages,
        "max_tokens": max_tokens or config.max_tokens,
    }

    if tools:
        body["tools"] = tools

    if stream:
        body["stream"] = True

    if thinking and config.supports_thinking:
        body["reasoning"] = {"max_tokens": 12000}
        body["max_tokens"] = 20000

    response = httpx.post(
        OPENROUTER_API_URL,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "HTTP-Referer": "https://neocad.app",
            "X-Title": "NeoCad",
        },
        json=body,
        timeout=300.0,
    )

    if response.status_code != 200:
        error_text = response.text
        try:
            from app.services.error_service import log_llm_error
            log_llm_error(
                message=f"OpenRouter API error ({response.status_code}): {error_text[:500]}",
                model=config.id,
                source="multi_model_client.openrouter_chat",
            )
        except Exception:
            pass
        raise ValueError(f"OpenRouter API error ({response.status_code}): {error_text}")

    return response.json()


def openrouter_chat_stream(
    model_key: str,
    messages: List[Dict[str, Any]],
    tools: Optional[List[Dict[str, Any]]] = None,
    thinking: bool = False,
    max_tokens: Optional[int] = None,
):
    """
    Call OpenRouter API with streaming. Yields SSE chunks.
    """
    config = get_model_config(model_key)
    api_key = get_openrouter_key()

    body: Dict[str, Any] = {
        "model": config.id,
        "messages": messages,
        "stream": True,
        "max_tokens": max_tokens or config.max_tokens,
    }

    if tools:
        body["tools"] = tools

    if thinking and config.supports_thinking:
        body["reasoning"] = {"max_tokens": 12000}
        body["max_tokens"] = 20000

    with httpx.stream(
        "POST",
        OPENROUTER_API_URL,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "HTTP-Referer": "https://neocad.app",
            "X-Title": "NeoCad",
        },
        json=body,
        timeout=300.0,
    ) as response:
        if response.status_code != 200:
            raise ValueError(f"OpenRouter streaming error ({response.status_code})")

        for line in response.iter_lines():
            if line.startswith("data: "):
                data = line[6:]
                if data == "[DONE]":
                    break
                try:
                    yield json.loads(data)
                except json.JSONDecodeError:
                    continue


def build_vision_message(
    text: str,
    image_path: Optional[str] = None,
    additional_images: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Build an OpenAI-format user message with optional images.

    IMPORTANT: Text comes FIRST, then images. This matches NeoCad's ordering
    and is critical for vision models to process the instruction before the image.
    """
    content = []

    # Text FIRST (matches NeoCad's formatUserMessage ordering)
    content.append({"type": "text", "text": text})

    # Collect all images
    image_blocks = []

    # Add primary image
    if image_path and os.path.exists(image_path):
        image_data, media_type = encode_image(image_path)
        image_blocks.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:{media_type};base64,{image_data}",
                "detail": "auto",
            },
        })

    # Add additional images
    if additional_images:
        for img_path in additional_images:
            if os.path.exists(img_path):
                img_data, img_mime = encode_image(img_path)
                image_blocks.append({
                    "type": "image_url",
                    "image_url": {
                        "url": f"data:{img_mime};base64,{img_data}",
                        "detail": "auto",
                    },
                })

    # Add "Reference images" label + images AFTER text (matches NeoCad)
    if image_blocks:
        content.append({"type": "text", "text": "Reference images:"})
        content.extend(image_blocks)

    return {"role": "user", "content": content}


def generate_title(messages: List[Dict[str, Any]]) -> str:
    """Generate a short title for a conversation using a fast model."""
    try:
        api_key = get_openrouter_key()
        title_prompt = (
            "Generate a short title for a 3D object. Rules:\n"
            "- Maximum 25 characters\n"
            "- Just the object name, nothing else\n"
            "- No explanations, notes, or commentary\n"
            '- Examples: "Coffee Mug", "Gear Assembly", "Phone Stand"'
        )

        response = httpx.post(
            OPENROUTER_API_URL,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "HTTP-Referer": "https://neocad.app",
                "X-Title": "NeoCad",
            },
            json={
                "model": OPENROUTER_TITLE_MODEL,
                "max_tokens": 30,
                "messages": [
                    {"role": "system", "content": title_prompt},
                    *messages,
                    {"role": "user", "content": "Title:"},
                ],
            },
            timeout=30.0,
        )

        if response.status_code == 200:
            data = response.json()
            title = data["choices"][0]["message"]["content"].strip()
            title = title.strip('"\'').strip()
            title = title.replace("Title:", "").strip()
            if len(title) > 27:
                title = title[:24] + "..."
            if len(title) >= 2:
                return title
    except Exception as e:
        print(f"[generate_title] Error: {e}")

    return "NeoCad Object"


# Legacy compatibility - create_client for older code paths
class MultiModelClient:
    """Wrapper for backward compatibility. Uses OpenRouter under the hood."""

    def __init__(self, model_id: str = None):
        self.model_key = model_id or get_default_model()
        self.config = get_model_config(self.model_key)

    def chat_with_vision(
        self,
        system_prompt: str,
        user_message: str,
        image_path: Optional[str] = None,
        temperature: float = 0.1,
    ) -> str:
        messages = [{"role": "system", "content": system_prompt}]
        messages.append(build_vision_message(user_message, image_path))

        result = openrouter_chat(self.model_key, messages)
        return result["choices"][0]["message"]["content"] or ""


def create_client(model_id: str = None) -> MultiModelClient:
    return MultiModelClient(model_id or get_default_model())
