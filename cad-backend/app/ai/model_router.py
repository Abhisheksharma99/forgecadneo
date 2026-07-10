"""
Free-Model Router — P7.2 (OpenRouter-only)

Routes AI chat requests through a configurable chain of free OpenRouter models,
falling back to a cheap paid terminal before the premium default.

Controlled by ENABLE_FREE_MODELS env var (default off → byte-identical passthrough).

Privacy rule (§0.10): has_customer_files=True skips ALL cost_tier=='free' models because
free endpoints may train on prompts. Customer-uploaded images always go to paid endpoints.

Chain walk behaviour:
  - Unknown slugs → warn + skip immediately (free slugs rotate without notice).
  - Missing capabilities (tools/vision) → skip.
  - 429 / 402 / 5xx / rate / quota / unsupported on a free slug → skip immediately (no backoff).
  - Terminal model (cost_tier 'cheap' or 'premium') → call_with_retry exponential backoff.
  - If chain has no tool-capable model and needs_tools → fall back to requested premium.
  - One log line per request: served_by / task / attempts.

apply_prompt_caching is a no-op for non-anthropic/* IDs, so caching markers are safe to
inject for any model key; they'll only affect Anthropic billing.
"""

import json
import logging
import os
import time
from typing import Any, Dict, List, Optional, Tuple

from app.ai.multi_model_client import (
    AVAILABLE_MODELS,
    get_default_model,
    get_model_config,
    openrouter_chat,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Default chains (slugs are OpenRouter model IDs, must match config.id in
# AVAILABLE_MODELS so capability flags are read from the registry).
# ---------------------------------------------------------------------------
_DEFAULT_CHAINS: Dict[str, List[str]] = {
    "code_gen": [
        "qwen/qwen3-coder:free",              # supports_tools=True
        "openai/gpt-oss-120b:free",           # supports_tools=True
        "nvidia/nemotron-3-super-120b-a12b:free",  # supports_tools=False (conservative)
        "deepseek/deepseek-v4-flash",          # cheap paid terminal, supports_tools=True
    ],
    "vision": [
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "nvidia/nemotron-nano-12b-v2-vl:free",
        "google/gemma-4-31b-it:free",
        "qwen/qwen3-vl-30b-a3b-instruct",     # cheap paid terminal
    ],
}


def _load_chains() -> Dict[str, List[str]]:
    raw = os.getenv("FREE_MODEL_ROUTING", "")
    if not raw:
        return _DEFAULT_CHAINS
    try:
        parsed = json.loads(raw)
        return {k: list(v) for k, v in parsed.items()}
    except Exception as exc:
        logger.warning("model_router: FREE_MODEL_ROUTING parse error (%s) — using defaults", exc)
        return _DEFAULT_CHAINS


# Parsed once at import time
_CHAINS: Dict[str, List[str]] = _load_chains()

# Feature flag — read once at import; toggle requires process restart (acceptable)
ENABLE_FREE_MODELS: bool = os.getenv("ENABLE_FREE_MODELS", "0") not in (
    "", "0", "false", "False", "no", "No",
)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _retry_terminal(func, max_retries: int = 3, base_delay: float = 2.0):
    """Exponential-backoff retry for rate-limits / transient errors on paid terminal."""
    last_err: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        try:
            return func()
        except Exception as exc:
            last_err = exc
            msg = str(exc).lower()
            is_rate = any(t in msg for t in [
                "429", "rate_limit", "rate limit", "too many requests", "quota",
            ])
            is_transient = any(t in msg for t in [
                "timeout", "connection", "500", "502", "503", "504",
            ])
            if (is_rate or is_transient) and attempt < max_retries:
                delay = base_delay * (2 ** attempt)
                logger.info(
                    "model_router: terminal retry %d/%d in %.0fs after: %s",
                    attempt + 1, max_retries, delay, str(exc)[:80],
                )
                time.sleep(delay)
                continue
            raise
    raise last_err  # type: ignore[misc]


def _resolve_slug_to_key(slug: str) -> Optional[str]:
    """Map an OpenRouter model ID (slug) to its AVAILABLE_MODELS key, or None if unknown."""
    # Direct key match first (convenience for tests / alternate configs)
    if slug in AVAILABLE_MODELS:
        return slug
    # Match by config.id
    for key, cfg in AVAILABLE_MODELS.items():
        if cfg.id == slug:
            return key
    return None


def _capability_skip_reason(model_key: str, needs_tools: bool, needs_vision: bool) -> str:
    """Return a human-readable skip reason if the model lacks required capabilities."""
    try:
        cfg = get_model_config(model_key)
    except ValueError:
        return f"model key {model_key!r} not in registry"
    if needs_tools and not cfg.supports_tools:
        return "does not support tool-calling"
    if needs_vision and not cfg.supports_vision:
        return "does not support vision"
    return ""


def _is_skippable_error(exc: Exception) -> bool:
    """True for errors that should cause an immediate skip to the next free slug."""
    msg = str(exc).lower()
    return any(t in msg for t in [
        "429", "402", "rate_limit", "rate limit", "too many requests",
        "quota", "unsupported", "500", "502", "503", "504", "5xx",
    ])


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def route_chat(
    task_type: str,
    needs_tools: bool,
    needs_vision: bool,
    has_customer_files: bool,
    requested_model: str,
    **chat_kwargs: Any,
) -> Tuple[Dict[str, Any], str]:
    """Route a chat request, returning (response_dict, served_model_key).

    Passthrough (byte-identical behaviour) when:
      • ENABLE_FREE_MODELS is off, OR
      • the caller explicitly requested a non-default model.

    In passthrough mode the call is a direct single openrouter_chat call with no
    internal retry; callers that want retry wrap this in call_with_retry themselves.
    """
    default_model = get_default_model()

    # ------------------------------------------------------------------
    # Passthrough branch
    # ------------------------------------------------------------------
    if not ENABLE_FREE_MODELS or requested_model != default_model:
        serve_key = requested_model
        cfg = AVAILABLE_MODELS.get(requested_model)
        if cfg is not None:
            if needs_vision and not cfg.supports_vision:
                # Text-only model can't accept image input (OpenRouter 404s:
                # "No endpoints found that support image input"); serve the
                # image request with the default model instead of failing.
                logger.warning(
                    "model_router: %s does not support vision — serving image "
                    "request with %s instead", requested_model, default_model,
                )
                serve_key = default_model
            elif has_customer_files and cfg.cost_tier == "free":
                # Privacy hard rule: free endpoints may train on prompts;
                # customer files must only go to paid no-training endpoints.
                logger.warning(
                    "model_router: %s is a free endpoint — customer files "
                    "rerouted to %s (privacy rule)", requested_model, default_model,
                )
                serve_key = default_model

        # Free endpoints are shared upstream pools that flake with 429/5xx
        # ("temporarily rate-limited upstream"). Don't fail the user's
        # generation over that — serve it with the default model instead.
        serve_cfg = AVAILABLE_MODELS.get(serve_key)
        can_fall_back = (
            serve_cfg is not None
            and serve_cfg.cost_tier == "free"
            and serve_key != default_model
        )
        try:
            resp = openrouter_chat(model_key=serve_key, **chat_kwargs)
        except Exception as exc:
            if can_fall_back and _is_skippable_error(exc):
                logger.warning(
                    "model_router: free model %s failed transiently (%s) — "
                    "serving with %s", serve_key, str(exc)[:120], default_model,
                )
                resp = openrouter_chat(model_key=default_model, **chat_kwargs)
                return resp, default_model
            raise
        # OpenRouter sometimes returns 200 with an error body instead of raising
        if can_fall_back and isinstance(resp, dict) and resp.get("error") \
                and _is_skippable_error(ValueError(str(resp["error"]))):
            logger.warning(
                "model_router: free model %s returned error body (%s) — "
                "serving with %s", serve_key, str(resp["error"])[:120], default_model,
            )
            resp = openrouter_chat(model_key=default_model, **chat_kwargs)
            return resp, default_model
        return resp, serve_key

    # ------------------------------------------------------------------
    # Free-model routing
    # ------------------------------------------------------------------
    chain_slugs: List[str] = _CHAINS.get(task_type, _CHAINS.get("code_gen", []))

    # Resolve slugs → model keys, warn + skip unknowns
    resolved_keys: List[str] = []
    for slug in chain_slugs:
        key = _resolve_slug_to_key(slug)
        if key is None:
            logger.warning("model_router: unknown slug %r — skipping", slug)
            continue
        resolved_keys.append(key)

    if not resolved_keys:
        logger.warning(
            "model_router: no valid models in chain for task=%s — falling back to %s",
            task_type, requested_model,
        )
        resp = openrouter_chat(model_key=requested_model, **chat_kwargs)
        return resp, requested_model

    # Safety: if tools are needed but no chain model supports them, fall back immediately
    if needs_tools and not any(
        AVAILABLE_MODELS[k].supports_tools
        for k in resolved_keys
        if k in AVAILABLE_MODELS
    ):
        logger.warning(
            "model_router: no chain model supports tools for task=%s — "
            "falling back to premium %s",
            task_type, requested_model,
        )
        resp = openrouter_chat(model_key=requested_model, **chat_kwargs)
        return resp, requested_model

    attempts = 0

    for model_key in resolved_keys:
        cfg = AVAILABLE_MODELS.get(model_key)
        if cfg is None:
            logger.warning("model_router: %r missing from AVAILABLE_MODELS — skipping", model_key)
            continue

        # Capability guard
        skip_reason = _capability_skip_reason(model_key, needs_tools, needs_vision)
        if skip_reason:
            logger.debug("model_router: skipping %s — %s", model_key, skip_reason)
            continue

        # Privacy rule: free endpoints may train on prompts; never send customer files there
        if has_customer_files and cfg.cost_tier == "free":
            logger.debug(
                "model_router: skipping free model %s — customer files present (privacy rule)",
                model_key,
            )
            continue

        is_terminal = cfg.cost_tier in ("cheap", "premium")
        attempts += 1

        try:
            if is_terminal:
                # Paid terminal: apply retry backoff
                def _call(mk: str = model_key) -> Dict[str, Any]:
                    return openrouter_chat(model_key=mk, **chat_kwargs)
                resp = _retry_terminal(_call, max_retries=3, base_delay=2.0)
            else:
                # Free slug: single attempt, skip immediately on failure
                resp = openrouter_chat(model_key=model_key, **chat_kwargs)

            logger.info(
                "model_router: served_by=%s task=%s attempts=%d",
                model_key, task_type, attempts,
            )
            return resp, model_key

        except Exception as exc:
            if not is_terminal and _is_skippable_error(exc):
                logger.info(
                    "model_router: skipping %s on error: %s", model_key, str(exc)[:120],
                )
                continue
            # Terminal error or non-skippable: re-raise
            raise

    # All chain candidates exhausted — fall back to requested premium model
    logger.warning(
        "model_router: all chain models exhausted for task=%s after %d attempts — "
        "falling back to %s",
        task_type, attempts, requested_model,
    )
    resp = openrouter_chat(model_key=requested_model, **chat_kwargs)
    logger.info(
        "model_router: served_by=%s task=%s attempts=%d (fallback)",
        requested_model, task_type, attempts + 1,
    )
    return resp, requested_model
