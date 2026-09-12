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
from contextvars import ContextVar
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

# OpenRouter configuration.
# OPENROUTER_BASE_URL lets dev point at an OpenAI-compatible gateway instead
# (e.g. a self-hosted OmniRoute at http://localhost:20128/v1) to avoid spending
# OpenRouter credits during local testing. Default is the real OpenRouter API.
OPENROUTER_BASE_URL = os.getenv(
    "OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"
).rstrip("/")
OPENROUTER_API_URL = f"{OPENROUTER_BASE_URL}/chat/completions"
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
    cost_tier: str = "premium"  # "free" | "cheap" | "premium"
    # True when the upstream slug no longer serves requests (OpenRouter retires
    # :free variants without notice). Retired models are hidden from the model
    # picker and skipped by the routing chains; re-probe before un-retiring.
    retired: bool = False


# Available models - matches NeoCad's model list via OpenRouter
AVAILABLE_MODELS: Dict[str, ModelConfig] = {
    # Frontier models (thinking-capable, highest quality)
    "claude-opus-5": ModelConfig(
        id="anthropic/claude-opus-5",
        name="Claude Opus 5",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "claude-fable-5": ModelConfig(
        id="anthropic/claude-fable-5",
        name="Claude Fable 5",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "claude-sonnet-5": ModelConfig(
        id="anthropic/claude-sonnet-5",
        name="Claude Sonnet 5",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gpt-5.6-sol": ModelConfig(
        id="openai/gpt-5.6-sol",
        name="GPT-5.6 Sol",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "grok-4.6": ModelConfig(
        id="x-ai/grok-4.6",
        name="Grok 4.6",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gemini-3.7-flash": ModelConfig(
        id="google/gemini-3.7-flash",
        name="Gemini 3.7 Flash",
        supports_thinking=True,
        max_tokens=8192,
        cost_tier="premium",
    ),
    # Top open-weight coders (Aug 2026: strong SWE-bench results at low cost)
    "kimi-k3": ModelConfig(
        id="moonshotai/kimi-k3",
        name="Kimi K3",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "kimi-k2.7-code": ModelConfig(
        id="moonshotai/kimi-k2.7-code",
        name="Kimi K2.7 Code",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "minimax-m3": ModelConfig(
        id="minimax/minimax-m3",
        name="MiniMax M3",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "deepseek-v4-pro": ModelConfig(
        id="deepseek/deepseek-v4-pro",
        name="DeepSeek V4 Pro",
        supports_vision=False,
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "glm-5.3": ModelConfig(
        id="z-ai/glm-5.3",
        name="GLM 5.3",
        supports_vision=False,
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "claude-opus-4.7": ModelConfig(
        id="anthropic/claude-opus-4.7",
        name="Claude Opus 4.7",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "claude-sonnet-4.6": ModelConfig(
        id="anthropic/claude-sonnet-4.6",
        name="Claude Sonnet 4.6",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gpt-5.5": ModelConfig(
        id="openai/gpt-5.5",
        name="GPT-5.5",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gemini-3.1-pro": ModelConfig(
        id="google/gemini-3.1-pro-preview",
        name="Gemini 3.1 Pro",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    # Vision-strong additions (image → 3D)
    "grok-4.5": ModelConfig(
        id="x-ai/grok-4.5",
        name="Grok 4.5",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "glm-4.6v": ModelConfig(
        id="z-ai/glm-4.6v",
        name="GLM 4.6V",
        max_tokens=8192,
        cost_tier="premium",
    ),
    "kimi-k2.6": ModelConfig(
        id="moonshotai/kimi-k2.6",
        name="Kimi K2.6",
        max_tokens=8192,
        cost_tier="premium",
    ),
    # Fast/cheap models (high throughput, lower cost)
    "gpt-5.4-mini": ModelConfig(
        id="openai/gpt-5.4-mini",
        name="GPT-5.4 Mini",
        max_tokens=8192,
        cost_tier="premium",
    ),
    "gemini-3-flash": ModelConfig(
        id="google/gemini-3-flash-preview",
        name="Gemini 3 Flash",
        supports_thinking=True,
        max_tokens=8192,
        cost_tier="premium",
    ),
    # --- Free models (OpenRouter :free variants, cost_tier='free') ---
    # Capability flags verified against the live OpenRouter catalog (Aug 2026).
    # Code generation — free chain
    "glm-5.2-free": ModelConfig(
        id="z-ai/glm-5.2:free",
        name="GLM 5.2 (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
        retired=True,  # 404 "unavailable for free" — paid slug only (probed 2026-09-12)
    ),
    "nemotron-ultra-550b-free": ModelConfig(
        id="nvidia/nemotron-3-ultra-550b-a55b:free",
        name="Nemotron Ultra 550B (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "north-mini-code-free": ModelConfig(
        id="cohere/north-mini-code:free",
        name="North Mini Code (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "nemotron-3.5-lightning-free": ModelConfig(
        id="nvidia/nemotron-3.5-lightning:free",
        name="Nemotron 3.5 Lightning (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "laguna-s-free": ModelConfig(
        id="poolside/laguna-s-2.1:free",
        name="Laguna S 2.1 (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "nemotron-nano-30b-free": ModelConfig(
        id="nvidia/nemotron-3-nano-30b-a3b:free",
        name="Nemotron Nano 30B (Free)",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
        retired=True,  # 404 "unavailable for free" (probed 2026-09-12)
    ),
    "nemotron-super-120b-free": ModelConfig(
        id="nvidia/nemotron-3-super-120b-a12b:free",
        name="Nemotron Super 120B (Free)",
        supports_vision=False,
        supports_tools=False,  # uncertain — set False conservatively
        max_tokens=8192,
        cost_tier="free",
    ),
    # Vision — free chain
    "dots-3-note-free": ModelConfig(
        id="dots-studio/dots-3-note-preview:free",
        name="Dots3 Note (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "nemotron-omni-30b-free": ModelConfig(
        id="nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        name="Nemotron Omni 30B (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "nemotron-nano-vl-free": ModelConfig(
        id="nvidia/nemotron-nano-12b-v2-vl:free",
        name="Nemotron Nano 12B VL (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
        retired=True,  # 404 "No endpoints found" (probed 2026-09-12)
    ),
    "gemma-4-31b-free": ModelConfig(
        id="google/gemma-4-31b-it:free",
        name="Gemma 4 31B (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "gemma-4-26b-free": ModelConfig(
        id="google/gemma-4-26b-a4b-it:free",
        name="Gemma 4 26B (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
    ),
    "inkling-free": ModelConfig(
        id="thinkingmachines/inkling:free",
        name="Inkling (Free)",
        supports_vision=True,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="free",
        retired=True,  # 403 "only available on agentic harnesses" (probed 2026-09-12)
    ),
    # --- Cheap paid terminals (cost_tier='cheap') ---
    "deepseek-v4-flash": ModelConfig(
        id="deepseek/deepseek-v4-flash",
        name="DeepSeek V4 Flash",
        supports_vision=False,
        supports_tools=True,
        max_tokens=8192,
        cost_tier="cheap",
    ),
    "qwen3-vl-30b-cheap": ModelConfig(
        id="qwen/qwen3-vl-30b-a3b-instruct",
        name="Qwen3 VL 30B",
        supports_vision=True,
        supports_tools=False,
        max_tokens=8192,
        cost_tier="cheap",
    ),
}

# Default model
DEFAULT_MODEL = "claude-sonnet-4.6"


# BYOK: per-request user key override. Set via set_byok_key() in the endpoint's
# async context BEFORE dispatching to the agent thread — anyio.to_thread copies
# the contextvar context into the worker, so all openrouter_chat calls for that
# request bill the user's key instead of the app's.
_byok_key: ContextVar[Optional[str]] = ContextVar("byok_openrouter_key", default=None)


def set_byok_key(key: Optional[str]) -> None:
    _byok_key.set(key)


def get_openrouter_key() -> str:
    byok = _byok_key.get()
    if byok:
        return byok
    key = os.getenv("OPENROUTER_API_KEY", "")
    if not key:
        raise ValueError(
            "OPENROUTER_API_KEY not set. Get one at https://openrouter.ai/keys"
        )
    return key


# =============================================================================
# Prompt caching (Anthropic via OpenRouter)
# =============================================================================
# Anthropic models support explicit prompt caching through `cache_control`
# breakpoints. OpenRouter passes these through. We cache (1) the static system
# prompt (e.g. the ~1.6k-token STRICT_CODE_PROMPT, sent on every inner call)
# and (2) the end of the conversation prefix, so multi-turn refinements reuse
# the full prior context instead of re-billing it each turn.
#
# OpenAI/Gemini cache automatically with no markers, so we only inject markers
# for Anthropic model IDs and leave other providers' messages untouched.

ENABLE_PROMPT_CACHE = os.getenv("ENABLE_PROMPT_CACHE", "1") != "0"


def _supports_prompt_cache(model_key: str) -> bool:
    if not ENABLE_PROMPT_CACHE:
        return False
    try:
        config = get_model_config(model_key)
    except Exception:
        return False
    return config.id.startswith("anthropic/")


def _mark_cache_breakpoint(msg: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy of msg with a cache_control breakpoint on its last content block."""
    content = msg.get("content")
    new_msg = dict(msg)
    if isinstance(content, str):
        new_msg["content"] = [
            {"type": "text", "text": content, "cache_control": {"type": "ephemeral"}}
        ]
    elif isinstance(content, list) and content:
        last = dict(content[-1])
        last["cache_control"] = {"type": "ephemeral"}
        new_msg["content"] = list(content[:-1]) + [last]
    return new_msg


def apply_prompt_caching(
    model_key: str, messages: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """Inject Anthropic cache_control breakpoints for cacheable prefixes.

    Marks two breakpoints (Anthropic allows up to 4):
      - the leading system message (caches the static instruction block), and
      - the final message (caches the whole system+history prefix so the next
        refinement turn reuses it).
    No-op for non-Anthropic models or when caching is disabled.
    """
    if not messages or not _supports_prompt_cache(model_key):
        return messages

    out = list(messages)
    if out[0].get("role") == "system":
        out[0] = _mark_cache_breakpoint(out[0])
    # Mark the end of the prefix (skip if it's the same single message already marked).
    if len(out) > 1:
        out[-1] = _mark_cache_breakpoint(out[-1])
    return out


def get_available_models() -> List[Dict[str, Any]]:
    """Get list of available models for frontend"""
    has_openrouter = bool(os.getenv("OPENROUTER_API_KEY"))
    models = []
    for key, config in AVAILABLE_MODELS.items():
        if config.retired:
            continue
        models.append({
            "id": key,
            "name": config.name,
            "provider": "openrouter",
            "available": has_openrouter,
            "supports_vision": config.supports_vision,
            "supports_thinking": config.supports_thinking,
            "cost_tier": config.cost_tier,
        })
    return models


def get_default_model() -> str:
    default = os.getenv("DEFAULT_AI_MODEL", DEFAULT_MODEL)
    cfg = AVAILABLE_MODELS.get(default)
    if cfg is not None and not cfg.retired:
        return default
    return DEFAULT_MODEL


# Default model for non-paying users — must be cost_tier='free'
FREE_DEFAULT_MODEL = "nemotron-ultra-550b-free"


def get_free_default_model() -> str:
    default = os.getenv("DEFAULT_FREE_AI_MODEL", FREE_DEFAULT_MODEL)
    cfg = AVAILABLE_MODELS.get(default)
    if cfg is not None and cfg.cost_tier == "free" and not cfg.retired:
        return default
    return FREE_DEFAULT_MODEL


def get_model_config(model_key: str) -> ModelConfig:
    if model_key in AVAILABLE_MODELS:
        return AVAILABLE_MODELS[model_key]
    # Try matching by OpenRouter ID directly
    for key, config in AVAILABLE_MODELS.items():
        if config.id == model_key:
            return config
    raise ValueError(f"Unknown model: {model_key}. Available: {list(AVAILABLE_MODELS.keys())}")


def _open_pdf_checked(pdf_path: str):
    """Open a PDF with pypdfium2, raising a user-friendly ValueError on failure."""
    try:
        import pypdfium2 as pdfium
    except ImportError:
        raise ValueError(
            "PDF support requires pypdfium2. Install it with: pip install pypdfium2"
        )

    try:
        doc = pdfium.PdfDocument(pdf_path)
    except pdfium.PdfiumError as e:
        if "password" in str(e).lower():
            raise ValueError(
                "This PDF is password-protected and cannot be read. "
                "Please remove the password protection and re-upload, "
                "or upload a PNG/JPG image of the drawing instead."
            )
        raise ValueError(
            "This PDF could not be read — the file appears to be corrupted "
            "or is not a valid PDF. Please re-export it from your CAD tool "
            "and try again, or upload a PNG/JPG image of the drawing instead."
        )

    if len(doc) == 0:
        doc.close()
        raise ValueError(
            "This PDF has no pages. Please upload a PDF containing the drawing, "
            "or a PNG/JPG image instead."
        )
    return doc


def validate_pdf(pdf_path: str) -> None:
    """Raise ValueError with a user-friendly message if the PDF can't be opened.

    Intended for upload-time validation so invalid files fail fast (HTTP 400)
    instead of erroring mid-generation.
    """
    try:
        import pypdfium2  # noqa: F401
    except ImportError:
        return  # Can't validate without pypdfium2; conversion will report later
    doc = _open_pdf_checked(pdf_path)
    doc.close()


def _convert_pdf_to_png(pdf_path: str) -> str:
    """Convert first page of a PDF to a PNG image using pypdfium2 (BSD/Apache).

    Renders at 2x resolution (≈144 DPI) for engineering drawing clarity.
    Caps the longest dimension at 4000px to avoid oversized images.
    Returns the path to the generated PNG.
    """
    doc = _open_pdf_checked(pdf_path)
    try:
        page = doc[0]
        # Page dimensions are in PDF points (1 pt = 1/72 inch)
        page_w = page.get_width()
        page_h = page.get_height()
        # Render at 2x resolution for engineering drawing clarity
        # Cap at 4000px on longest side to avoid oversized images
        zoom = 2.0
        if max(page_w * zoom, page_h * zoom) > 4000:
            zoom = 4000.0 / max(page_w, page_h)
        bitmap = page.render(scale=zoom)
        pil_image = bitmap.to_pil()
        png_path = pdf_path.rsplit(".", 1)[0] + ".png"
        pil_image.save(png_path)
        rendered_w, rendered_h = pil_image.size
        print(f"[PDF] Converted {pdf_path} → {png_path} ({rendered_w}x{rendered_h})")
        return png_path
    finally:
        doc.close()


def extract_pdf_vector_context(pdf_path: str) -> Optional[str]:
    """Extract structured vector/text context from a CAD-exported PDF (page 1).

    Returns a compact context string (~2000 chars max) with dimension strings,
    vector object counts, and page size.  Returns None for scanned / raster-only
    PDFs (no text layer) or PDFs with too few vector objects to be a CAD drawing.
    """
    import re
    try:
        import pdfplumber
    except ImportError:
        return None

    try:
        with pdfplumber.open(pdf_path) as pdf:
            if not pdf.pages:
                return None
            page = pdf.pages[0]

            # Scanned/raster check: no text layer → not a CAD-exported PDF
            words = page.extract_words() or []
            if not words:
                return None

            lines = page.lines or []
            rects = page.rects or []
            curves = page.curves or []
            n_vector = len(lines) + len(rects) + len(curves)

            # Require enough vector structure to be useful (CAD drawings have many)
            if n_vector < 5:
                return None

            # Regex: dimension-like tokens (numbers+units, Ø, R, ± prefixes)
            DIM_RE = re.compile(
                r'(?:Ø|R|±)\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:mm|cm|in|ft|°)'
            )
            all_text = " ".join(w["text"] for w in words)
            dims = DIM_RE.findall(all_text)

            pw, ph = page.width, page.height
            parts = [
                f"[PDF Vector Context] Page: {pw:.0f}x{ph:.0f} pts",
                f"Vector objects: {len(lines)} lines, {len(rects)} rects, {len(curves)} curves",
            ]
            if dims:
                parts.append(f"Dimensions: {', '.join(dims[:40])}")
            else:
                raw = [w["text"] for w in words[:30]]
                parts.append(f"Text content: {' '.join(raw)}")

            context = "\n".join(parts)
            return context[:2000]

    except Exception:
        return None


def encode_image(image_path: str) -> tuple:
    """Encode image to base64 and get media type. Converts PDFs to PNG first."""
    ext = Path(image_path).suffix.lower()

    # Convert PDF to PNG before encoding
    if ext == ".pdf":
        try:
            image_path = _convert_pdf_to_png(image_path)
            ext = ".png"
        except Exception as e:
            # If PDF conversion fails, fall back to trying to read as-is
            # This handles corrupted PDFs or unsupported formats gracefully
            print(f"[PDF] Conversion failed for {image_path}: {e}")
            raise ValueError(
                "Failed to process PDF. The file may be corrupted or in an unsupported format. "
                "Please upload a PNG/JPG image of the drawing instead."
            )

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


def _log_cache_usage(model_id: str, usage: Optional[Dict[str, Any]]) -> None:
    """Print a compact cache-effectiveness line from OpenRouter usage details."""
    if not usage:
        return
    try:
        prompt = usage.get("prompt_tokens", 0)
        details = usage.get("prompt_tokens_details") or {}
        cached = details.get("cached_tokens", 0)
        completion = usage.get("completion_tokens", 0)
        if prompt:
            pct = (cached / prompt * 100) if prompt else 0
            print(
                f"[Tokens] {model_id}: prompt={prompt} (cached={cached}, {pct:.0f}%) "
                f"completion={completion}"
            )
    except Exception:
        pass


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
        "messages": apply_prompt_caching(model_key, messages),
        "max_tokens": max_tokens or config.max_tokens,
        # Ask OpenRouter to return detailed usage (incl. cached prompt tokens)
        # so cache effectiveness can be measured.
        "usage": {"include": True},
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

    data = response.json()
    _log_cache_usage(config.id, data.get("usage"))
    return data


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
        "messages": apply_prompt_caching(model_key, messages),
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
    pdf_vector_context: Optional[str] = None,  # pre-extracted CAD vector context; auto-detected for .pdf paths
) -> Dict[str, Any]:
    """Build an OpenAI-format user message with optional images.

    IMPORTANT: Text comes FIRST, then images. This matches NeoCad's ordering
    and is critical for vision models to process the instruction before the image.

    For PDF image_path, vector context is auto-extracted via pdfplumber and
    appended to the text block so vision models get both the rasterised image
    and the structured dimension/line metadata.  Non-PDF paths are unchanged.
    """
    # Auto-extract vector context for PDF inputs (unless caller pre-supplied one)
    if image_path and pdf_vector_context is None:
        if Path(image_path).suffix.lower() == ".pdf":
            pdf_vector_context = extract_pdf_vector_context(image_path)

    content = []

    # Text FIRST — append PDF vector context when available (CAD drawings only)
    full_text = text if not pdf_vector_context else f"{text}\n\n{pdf_vector_context}"
    content.append({"type": "text", "text": full_text})

    # Collect all images
    image_blocks = []

    # Add primary image
    if image_path and os.path.exists(image_path):
        try:
            image_data, media_type = encode_image(image_path)
            image_blocks.append({
                "type": "image_url",
                "image_url": {
                    "url": f"data:{media_type};base64,{image_data}",
                    "detail": "auto",
                },
            })
        except ValueError as e:
            # Image conversion failed — log and continue with text only
            print(f"[vision] Skipping image {image_path}: {e}")

    # Add additional images
    if additional_images:
        for img_path in additional_images:
            if os.path.exists(img_path):
                try:
                    img_data, img_mime = encode_image(img_path)
                    image_blocks.append({
                        "type": "image_url",
                        "image_url": {
                            "url": f"data:{img_mime};base64,{img_data}",
                            "detail": "auto",
                        },
                    })
                except ValueError as e:
                    print(f"[vision] Skipping additional image {img_path}: {e}")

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
