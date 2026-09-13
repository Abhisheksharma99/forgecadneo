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
import re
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
    "claude-fable-5.1": ModelConfig(
        id="anthropic/claude-fable-5.1",
        name="Claude Fable 5.1",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gpt-6-astra": ModelConfig(
        id="openai/gpt-6-astra",
        name="GPT-6 Astra",
        supports_thinking=True,
        max_tokens=16000,
        cost_tier="premium",
    ),
    "gpt-6-astra-pro": ModelConfig(
        id="openai/gpt-6-astra-pro",
        name="GPT-6 Astra Pro",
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
        retired=True,  # 404 "unavailable for free" — paid slug only (probed 2026-09-12, reconfirmed 2026-09-13)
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
        retired=True,  # 404 "unavailable for free" (probed 2026-09-12, reconfirmed 2026-09-13)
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
        retired=True,  # 404 "No endpoints found" (probed 2026-09-12, reconfirmed 2026-09-13)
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
        retired=True,  # 403 "only available on agentic harnesses" (probed 2026-09-12, reconfirmed 2026-09-13)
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


# Best free model per task. These are separate because most free models are
# text-only: defaulting an image request to a text model is how an upload ends
# up silently rerouted to a paid vision model.
FREE_DEFAULT_MODEL = "nemotron-ultra-550b-free"          # text / code generation
# Benchmarked on a 3-sheet inch drawing, 2026-09-13:
#   nemotron-omni-30b  991s, dimensionally exact (101.60 x 48.26 x 19.05)
#   gemma-4-26b        307s, but dropped the inch->mm conversion: 3.42 x 1.32
#   gemma-4-31b       1237s, no usable geometry
# The fast one silently returns a part 25.4x undersized, which for CAM scraps
# material — so correctness wins and the proxy timeouts accommodate the slower
# model. Free vision is genuinely marginal for drawings; paid finishes in ~60s.
FREE_VISION_DEFAULT_MODEL = "nemotron-omni-30b-free"     # drawing / image → 3D

# Best paid model per task, for subscribers. Frontier models are all
# vision-capable, so the split is about which one is strongest at each job
# rather than about capability.
PAID_DEFAULT_MODEL = "claude-fable-5.1"          # text / code generation
PAID_VISION_DEFAULT_MODEL = "gpt-6-astra"        # drawing / image → 3D


def _usable_free(model_key: Optional[str], needs_vision: bool) -> bool:
    cfg = AVAILABLE_MODELS.get(model_key or "")
    return (
        cfg is not None
        and cfg.cost_tier == "free"
        and not cfg.retired
        and (cfg.supports_vision or not needs_vision)
    )


def get_free_default_model(needs_vision: bool = False) -> str:
    """Best free model for the task, honouring env overrides.

    Falls through to any registered free model with the needed capability, so a
    retired or mis-set default degrades to something that works instead of
    handing back a text-only model for an image request.
    """
    env_var = "DEFAULT_FREE_VISION_AI_MODEL" if needs_vision else "DEFAULT_FREE_AI_MODEL"
    preferred = FREE_VISION_DEFAULT_MODEL if needs_vision else FREE_DEFAULT_MODEL

    for candidate in (os.getenv(env_var), preferred):
        if _usable_free(candidate, needs_vision):
            return candidate

    for key in AVAILABLE_MODELS:
        if _usable_free(key, needs_vision):
            return key
    return FREE_DEFAULT_MODEL


def _usable_paid(model_key: Optional[str], needs_vision: bool) -> bool:
    cfg = AVAILABLE_MODELS.get(model_key or "")
    return (
        cfg is not None
        and cfg.cost_tier != "free"
        and not cfg.retired
        and (cfg.supports_vision or not needs_vision)
    )


def get_paid_default_model(needs_vision: bool = False) -> str:
    """Best paid model for the task, honouring env overrides."""
    env_var = "DEFAULT_PAID_VISION_AI_MODEL" if needs_vision else "DEFAULT_PAID_AI_MODEL"
    preferred = PAID_VISION_DEFAULT_MODEL if needs_vision else PAID_DEFAULT_MODEL

    for candidate in (os.getenv(env_var), preferred):
        if _usable_paid(candidate, needs_vision):
            return candidate
    return get_default_model()


def get_default_model_for_task(
    needs_vision: bool = False, allow_paid: bool = False
) -> str:
    """Model to use when the request names none.

    Subscribers land on the strongest paid model for the job; free-tier users
    land on the best free one. Free models are markedly slower and weaker at
    drawings, so defaulting a paying customer to one would be a downgrade they
    did not ask for — and defaulting a free user to a paid one just fails at the
    paywall.
    """
    if allow_paid:
        return get_paid_default_model(needs_vision)
    return get_free_default_model(needs_vision)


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


# Multi-sheet drawing sets are common (stock → op1 → op2, or one view per sheet).
# Cap how many we rasterise so a 60-page catalogue can't blow up the vision payload.
MAX_PDF_PAGES = 8


def _page_png_path(pdf_path: str, index: int) -> str:
    """PNG path for a 0-based page index. Page 0 keeps the legacy <stem>.png name
    so the session drawing endpoint and any existing files stay valid."""
    stem = pdf_path.rsplit(".", 1)[0]
    return f"{stem}.png" if index == 0 else f"{stem}_p{index + 1}.png"


def _render_page(page, png_path: str) -> str:
    """Rasterise one pypdfium2 page at ~144 DPI, capped at 4000px on the long side."""
    # Page dimensions are in PDF points (1 pt = 1/72 inch)
    page_w = page.get_width()
    page_h = page.get_height()
    zoom = 2.0
    if max(page_w * zoom, page_h * zoom) > 4000:
        zoom = 4000.0 / max(page_w, page_h)
    pil_image = page.render(scale=zoom).to_pil()
    pil_image.save(png_path)
    print(f"[PDF] Rendered → {png_path} ({pil_image.size[0]}x{pil_image.size[1]})")
    return png_path


def convert_pdf_to_pngs(pdf_path: str, max_pages: int = MAX_PDF_PAGES) -> List[str]:
    """Rasterise every sheet of a PDF to PNG, in page order.

    Engineering drawing sets routinely span several sheets (raw stock, then one
    sheet per machining operation, or one sheet per view). Rendering only page 1
    silently drops every feature documented on the later sheets, so all sheets
    are rendered and handed to the vision model together.

    Already-rendered pages are reused — build_vision_message is called again on
    every chat refinement for the same drawing.
    """
    doc = _open_pdf_checked(pdf_path)
    try:
        n_pages = min(len(doc), max_pages)
        paths = []
        for i in range(n_pages):
            png_path = _page_png_path(pdf_path, i)
            if os.path.exists(png_path) and os.path.getsize(png_path) > 0:
                paths.append(png_path)
                continue
            paths.append(_render_page(doc[i], png_path))
        if len(doc) > n_pages:
            print(f"[PDF] {pdf_path}: {len(doc)} pages, using first {n_pages}")
        return paths
    finally:
        doc.close()


def _convert_pdf_to_png(pdf_path: str) -> str:
    """Convert the first page of a PDF to a PNG image using pypdfium2 (BSD/Apache).

    Returns the path to the generated PNG. Used where a single representative
    image is needed (drawing thumbnails); the AI pipeline uses
    convert_pdf_to_pngs so it sees every sheet.
    """
    doc = _open_pdf_checked(pdf_path)
    try:
        return _render_page(doc[0], _page_png_path(pdf_path, 0))
    finally:
        doc.close()


# "DIMENSIONS ARE IN INCHES" style title-block notes. Getting this wrong scales
# the whole part by 25.4x, so it is stated explicitly to the model.
_INCH_RE = re.compile(r"\b(?:INCH(?:ES)?|IN\.?\s*\[|DECIMAL\s+INCH)\b", re.I)
_MM_RE = re.compile(r"\b(?:MILLIMET(?:ER|RE)S?|MM)\b", re.I)

# Dimension-like tokens. Inch drawings write leading-point decimals (.750, R.313)
# and repeat counts (7X, 2X), so those forms have to be matched too.
_DIM_RE = re.compile(
    r'\d+X(?=\s|$)'                                 # repeat counts: 2X, 7X, 13X
    r'|(?:Ø|R|±)\s*\d*\.?\d+'                       # Ø.250, R.313, R5, ±.005
    r'|\b\d+-\d+\s*UN[CFJE]?(?:-\d?[AB])?'          # 10-32 UNF-2B
    r'|\bM\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?'     # M6x1
    r'|\d*\.\d+\s*(?:mm|cm|in|ft|°)?'               # .750, 4.000, 45.00°
    r'|\b\d+\s*(?:mm|cm|in|ft|°)'                   # 25mm, 45°
)


def detect_drawing_units(text: str) -> Optional[str]:
    """Return 'inch', 'mm' or None from a drawing's title-block text."""
    if _INCH_RE.search(text):
        return "inch"
    if _MM_RE.search(text):
        return "mm"
    return None


_MULTI_SHEET_RULES = """\
MULTI-SHEET DRAWING SET — {n} sheets are attached, in order.
Read every sheet before writing any code. They describe ONE part unless the
title blocks name different part numbers.

- Machining drawing sets are usually PROGRESSIVE: sheet 1 is the raw stock
  envelope and each later sheet shows the part after one more operation.
  Features are CUMULATIVE — the finished part is the stock from sheet 1 with
  every hole, pocket, slot and chamfer from EVERY later sheet REMOVED.
- If instead each sheet is a different view or detail of the same part, merge
  them into one model; do not emit one model per sheet.
- Never model only the last sheet, and never model only sheet 1. A model that
  omits a feature dimensioned on any sheet is wrong.
- Use the title block on each sheet ("SHEET n OF m", DWG NO., TITLE, MATERIAL)
  to work out the sheet order and whether parts differ.

OUTPUT SHAPE FOR A PROGRESSIVE SET — this is where these drawings go wrong:

- Emit ONE solid. Do NOT emit an `// [Assembly]` marker and do NOT split the
  operations into modules that get instantiated side by side. Sheets are stages
  of one piece of metal, not parts that bolt together.
- A hole, pocket or slot is MATERIAL REMOVED. It belongs inside difference() as
  a cutter, never as a shape that is drawn on its own. A module named for an
  operation ("add_holes", "add_pocket") that is instantiated additively puts
  solid pegs and solid blobs where the voids should be.
- The correct shape is one difference(): the stock first, then every cutter
  from every sheet.

    difference() {{
        cube([length, width, thickness]);          // sheet 1 stock
        for (p = hole_positions) translate(...)    // sheet 2 holes
            cylinder(...);
        translate(...) linear_extrude(...)         // sheet 3 pocket
            polygon(pocket_points);
    }}

- Model only features that are actually dimensioned. Do not invent fillets,
  chamfers or slots to "finish" the part, and never approximate a fillet with a
  sphere — an unasked-for sphere is a defect, not a detail.
"""

_ORDINATE_RULES = """\
READING THE DIMENSIONS
- Ordinate dimensions (a row/column of values measured from a single 0 datum
  along the edges) give absolute feature positions from that datum corner, not
  distances between adjacent features.
- "nX <value>" means the value repeats on n features; pair the horizontal and
  vertical ordinate values to place each one.
- Threaded holes (e.g. "10-32 UNF-2B", "M6x1") are modelled as a plain
  cylindrical hole at the TAP DRILL diameter to the stated depth. Do not model
  thread helices. Note the callout in a comment.
- "TYP" means the dimension repeats on all like features; a depth symbol
  followed by a value is a blind depth, not a through hole.
"""

_INCH_RULES = """\
UNITS — this drawing is dimensioned in INCHES, but the model must be in
millimetres (STEP/STL export is mm). Declare `inch = 25.4;` as the first
parameter and write every dimension as its drawing value times `inch`
(e.g. `plate_length = 4.000 * inch;`). Never paste inch values as bare numbers.
"""

_MM_RULES = """\
UNITS — this drawing is dimensioned in MILLIMETRES. Use the values as-is; the
model and all exports are in mm.
"""


_PROGRESSIVE_VERDICT = """\
MEASURED: every sheet plots the same outer envelope, so this is ONE part shown
at successive machining stages — not {n} separate parts. Emit a single solid.
"""

_MULTI_PART_VERDICT = """\
MEASURED: the sheets plot different outer envelopes, so these are separate
parts. Emit one module per part plus an `// [Assembly]` marker instantiating
them, per the assembly rules.
"""


def drawing_set_guidance(
    n_sheets: int, units: Optional[str], kind: Optional[str] = None
) -> Optional[str]:
    """Extra instructions for engineering-drawing PDFs: sheet handling and units.

    Returned as part of the user message (not the system prompt) so it only
    appears when a drawing is actually attached.
    """
    parts = []
    if n_sheets > 1:
        parts.append(_MULTI_SHEET_RULES.format(n=n_sheets))
        # A measurement beats a heuristic the model has to infer from titles.
        if kind == "progressive":
            parts.append(_PROGRESSIVE_VERDICT.format(n=n_sheets))
        elif kind == "multi-part":
            parts.append(_MULTI_PART_VERDICT)
    parts.append(_ORDINATE_RULES)
    if units == "inch":
        parts.append(_INCH_RULES)
    elif units == "mm":
        parts.append(_MM_RULES)
    return "\n".join(parts) if parts else None


def _sheet_set_kind(pdf_path: str) -> Optional[str]:
    """'progressive' | 'multi-part' | 'single', measured from the sheets."""
    try:
        from app.ai.pdf_geometry import classify_sheet_set, extract_sheet_geometry

        kind = classify_sheet_set(extract_sheet_geometry(pdf_path))
        return None if kind == "unknown" else kind
    except Exception:
        return None


def _exact_geometry_context(pdf_path: str) -> Optional[str]:
    """Exact vector geometry recovered from a CAD-exported PDF, if any.

    Imported lazily and failure-tolerant: a drawing that defeats the extractor
    should degrade to image-plus-text, never break generation.
    """
    try:
        from app.ai.pdf_geometry import extract_sheet_geometry, format_geometry_context

        return format_geometry_context(extract_sheet_geometry(pdf_path))
    except Exception as e:
        print(f"[PDF Geometry] skipped for {pdf_path}: {e}")
        return None


def extract_pdf_vector_context(pdf_path: str, max_pages: int = MAX_PDF_PAGES) -> Optional[str]:
    """Extract structured vector/text context from a CAD-exported PDF, all sheets.

    Returns a compact context string with per-sheet dimension strings, vector
    object counts and page size, plus detected units. Returns None for scanned /
    raster-only PDFs (no text layer) or PDFs with too few vector objects to be a
    CAD drawing.
    """
    try:
        import pdfplumber
    except ImportError:
        return None

    try:
        with pdfplumber.open(pdf_path) as pdf:
            if not pdf.pages:
                return None

            pages = pdf.pages[:max_pages]
            n_sheets = len(pdf.pages)
            sheet_blocks = []
            corpus = []

            for i, page in enumerate(pages):
                words = page.extract_words() or []
                if not words:
                    continue

                lines = page.lines or []
                rects = page.rects or []
                curves = page.curves or []
                n_vector = len(lines) + len(rects) + len(curves)
                if n_vector < 5:
                    continue

                all_text = " ".join(w["text"] for w in words)
                corpus.append(all_text)
                dims = _DIM_RE.findall(all_text)

                block = [
                    f"-- SHEET {i + 1} OF {n_sheets} "
                    f"({page.width:.0f}x{page.height:.0f} pts, "
                    f"{len(lines)} lines, {len(rects)} rects, {len(curves)} curves)",
                ]
                # Both: the dimension index is the authoritative numbers, the raw
                # text carries callouts and notes the regex does not model.
                if dims:
                    block.append(f"Dimensions: {', '.join(dims[:60])}")
                block.append(f"Text content: {' '.join(w['text'] for w in words[:90])}")
                sheet_blocks.append("\n".join(block))

            if not sheet_blocks:
                return None

            header = [f"[PDF Vector Context] {n_sheets} sheet(s) in this drawing set"]
            units = detect_drawing_units(" ".join(corpus))
            if units:
                header.append(f"Title-block units: {units.upper()}")

            context = "\n".join(header + sheet_blocks)
            # Budget scales with sheet count so later sheets aren't truncated away
            return context[: 2000 * max(1, len(sheet_blocks))]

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


class OpenRouterError(ValueError):
    """An upstream OpenRouter failure, parsed into something actionable.

    Subclasses ValueError so existing `except ValueError` handlers around model
    calls keep working, while callers that care can read the parsed fields and
    map them onto a sensible HTTP status.
    """

    def __init__(
        self,
        message: str,
        *,
        status_code: int,
        reason: Optional[str] = None,
        retry_after: Optional[int] = None,
        transient: bool = False,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.reason = reason
        self.retry_after = retry_after
        # True when simply trying again later is expected to succeed.
        self.transient = transient


def describe_openrouter_error(response, model: str = "") -> OpenRouterError:
    """Turn an OpenRouter error response into a message worth showing someone.

    OpenRouter returns a JSON envelope whose useful parts are buried; dumping it
    raw puts a wall of JSON in front of the user. In particular an upstream 402
    must never be reported as if the *end user* were out of credits — that is
    the operator's provider account, and conflating the two tells a paying
    customer to buy credits they already have.
    """
    status = response.status_code
    reason = None
    retry_after = None
    provider_message = ""

    try:
        payload = response.json().get("error") or {}
        provider_message = str(payload.get("message") or "")
        metadata = payload.get("metadata") or {}
        reason = metadata.get("reason")
        headers = metadata.get("headers") or {}
        raw_retry = headers.get("Retry-After") or response.headers.get("Retry-After")
        if raw_retry:
            retry_after = int(float(raw_retry))
    except Exception:
        provider_message = (response.text or "")[:200]

    if retry_after is None:
        try:
            retry_after = int(float(response.headers.get("Retry-After", "")))
        except (TypeError, ValueError):
            retry_after = None

    wait = (
        f" Try again in about {retry_after} seconds."
        if retry_after
        else " Try again shortly."
    )

    if status == 402 and reason == "in_flight_budget_exhausted":
        # Concurrency ceiling, not an empty wallet — several generations are
        # already running against the same provider account.
        return OpenRouterError(
            "The AI provider is handling as many simultaneous requests as this "
            "account allows." + wait,
            status_code=status,
            reason=reason,
            retry_after=retry_after,
            transient=True,
        )
    if status == 402:
        return OpenRouterError(
            "The AI provider account is out of credits. This is a service-side "
            "issue, not your account — please let us know if it persists.",
            status_code=status,
            reason=reason,
        )
    if status == 429:
        return OpenRouterError(
            "The AI provider is rate limiting requests." + wait,
            status_code=status,
            reason=reason,
            retry_after=retry_after,
            transient=True,
        )
    if status == 401:
        return OpenRouterError(
            "The AI provider rejected our credentials. Check OPENROUTER_API_KEY.",
            status_code=status,
            reason=reason,
        )
    if status >= 500:
        return OpenRouterError(
            f"The AI provider is temporarily unavailable ({status})." + wait,
            status_code=status,
            reason=reason,
            retry_after=retry_after,
            transient=True,
        )

    detail = f": {provider_message}" if provider_message else ""
    model_note = f" while calling {model}" if model else ""
    return OpenRouterError(
        f"The AI provider returned an error ({status}){model_note}{detail}",
        status_code=status,
        reason=reason,
    )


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
        error = describe_openrouter_error(response, model=config.id)
        try:
            from app.services.error_service import log_llm_error
            log_llm_error(
                message=f"OpenRouter {response.status_code} ({error.reason or 'unknown'}): "
                        f"{response.text[:500]}",
                model=config.id,
                source="multi_model_client.openrouter_chat",
            )
        except Exception:
            pass
        raise error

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
    is_pdf = bool(image_path) and Path(image_path).suffix.lower() == ".pdf"

    # Auto-extract vector context for PDF inputs (unless caller pre-supplied one)
    if is_pdf and pdf_vector_context is None:
        pdf_vector_context = extract_pdf_vector_context(image_path)

    # A PDF may hold several sheets; rasterise them all so no sheet's features
    # are silently dropped.
    sheet_paths: List[str] = []
    if is_pdf and os.path.exists(image_path):
        try:
            sheet_paths = convert_pdf_to_pngs(image_path)
        except ValueError as e:
            print(f"[vision] PDF rasterisation failed for {image_path}: {e}")

    content = []

    # Text FIRST — append PDF vector context when available (CAD drawings only)
    text_parts = [text]
    if is_pdf:
        guidance = drawing_set_guidance(
            len(sheet_paths) or 1,
            detect_drawing_units(pdf_vector_context or ""),
            _sheet_set_kind(image_path),
        )
        if guidance:
            text_parts.append(guidance)
    if pdf_vector_context:
        text_parts.append(pdf_vector_context)
    if is_pdf:
        geometry = _exact_geometry_context(image_path)
        if geometry:
            text_parts.append(geometry)
    content.append({"type": "text", "text": "\n\n".join(text_parts)})

    # Collect all images, each preceded by a label so the model can tell which
    # sheet it is looking at.
    image_blocks = []

    def add_image(path: str, label: Optional[str] = None) -> None:
        try:
            img_data, img_mime = encode_image(path)
        except ValueError as e:
            print(f"[vision] Skipping image {path}: {e}")
            return
        if label:
            image_blocks.append({"type": "text", "text": label})
        image_blocks.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:{img_mime};base64,{img_data}",
                "detail": "auto",
            },
        })

    if sheet_paths:
        multi = len(sheet_paths) > 1
        for i, sheet in enumerate(sheet_paths):
            add_image(sheet, f"SHEET {i + 1} OF {len(sheet_paths)}:" if multi else None)
    elif image_path and os.path.exists(image_path):
        add_image(image_path)

    # Add additional images
    if additional_images:
        for img_path in additional_images:
            if os.path.exists(img_path):
                add_image(img_path)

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
