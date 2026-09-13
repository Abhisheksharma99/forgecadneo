"""
Free-Model Router — P7.2 (OpenRouter-only)

Routes AI chat requests through a configurable chain of free OpenRouter models,
falling back to a cheap paid terminal before the premium default.

Controlled by ENABLE_FREE_MODELS env var (default off → byte-identical passthrough).

Privacy rule (§0.10): has_customer_files=True skips cost_tier=='free' models by default,
on the assumption that free endpoints are likelier to retain or train on prompts. That is a
proxy, not a verified guarantee — see ALLOW_FREE_MODELS_WITH_FILES below, which also opts out.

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

from fastapi import HTTPException

from app.ai.multi_model_client import (
    AVAILABLE_MODELS,
    OpenRouterError,
    get_default_model,
    get_model_config,
    openrouter_chat,
)

logger = logging.getLogger(__name__)


class FreeModelsBusyError(HTTPException):
    """All free models failed for a non-paying user. Subclasses HTTPException so
    it propagates through endpoints' existing `except HTTPException: raise`
    blocks instead of being wrapped as a 500."""

    def __init__(self, detail: str = (
        "Free AI models are busy right now. Please retry in a moment, "
        "or upgrade to Pro for guaranteed access to premium models."
    )):
        super().__init__(status_code=503, detail=detail)

# ---------------------------------------------------------------------------
# Default chains (slugs are OpenRouter model IDs, must match config.id in
# AVAILABLE_MODELS so capability flags are read from the registry).
# ---------------------------------------------------------------------------
_DEFAULT_CHAINS: Dict[str, List[str]] = {
    "code_gen": [
        "nvidia/nemotron-3-ultra-550b-a55b:free",  # supports_tools=True
        "cohere/north-mini-code:free",             # supports_tools=True
        "nvidia/nemotron-3.5-lightning:free",      # supports_tools=True
        "poolside/laguna-s-2.1:free",              # supports_tools=True
        "nvidia/nemotron-3-super-120b-a12b:free",  # supports_tools=False (conservative)
        "deepseek/deepseek-v4-flash",              # cheap paid terminal, supports_tools=True
    ],
    "vision": [
        # Ordered by what actually returns usable OpenSCAD from a drawing
        # (probed 2026-09-13), not by parameter count. dots-3-note reads the
        # sheets correctly but spends its whole completion budget reasoning and
        # returns nothing, so the reasoning model that does emit code leads.
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
        "dots-studio/dots-3-note-preview:free",    # 280B doc/chart specialist
        "qwen/qwen3-vl-30b-a3b-instruct",          # cheap paid terminal
    ],
}


def _validate_chains(chains: Dict[str, List[str]], source: str) -> bool:
    """True if every chain has ≥1 slug resolvable against AVAILABLE_MODELS.

    Free OpenRouter slugs rotate without notice (two died silently in Aug 2026);
    catching a fully-dead chain at import beats a runtime 503 for free users.
    Unknown individual slugs are logged but tolerated — the walk skips them.
    """
    ok = True
    for task_type, slugs in chains.items():
        resolved = [s for s in slugs if _resolve_slug_to_key(s) is not None]
        for slug in slugs:
            if _resolve_slug_to_key(slug) is None:
                logger.error(
                    "model_router: %s chain %r references unknown slug %r",
                    source, task_type, slug,
                )
        if not resolved:
            logger.error(
                "model_router: %s chain %r has NO resolvable models", source, task_type,
            )
            ok = False
    return ok


def _load_chains() -> Dict[str, List[str]]:
    raw = os.getenv("FREE_MODEL_ROUTING", "")
    if not raw:
        return _DEFAULT_CHAINS
    try:
        parsed = json.loads(raw)
        chains = {k: list(v) for k, v in parsed.items()}
    except Exception as exc:
        logger.warning("model_router: FREE_MODEL_ROUTING parse error (%s) — using defaults", exc)
        return _DEFAULT_CHAINS
    if not _validate_chains(chains, "FREE_MODEL_ROUTING"):
        logger.error("model_router: FREE_MODEL_ROUTING invalid — falling back to default chains")
        return _DEFAULT_CHAINS
    return chains


def _env_flag(name: str, default: str = "0") -> bool:
    return os.getenv(name, default) not in ("", "0", "false", "False", "no", "No")


# Feature flag — read once at import; toggle requires process restart (acceptable)
ENABLE_FREE_MODELS: bool = _env_flag("ENABLE_FREE_MODELS")

# Uploaded drawings are customer IP — Chuck's test part is stamped PROPRIETARY
# AND CONFIDENTIAL — so by default a file upload is served by a paid model even
# when a free one was picked.
#
# Be honest about what this buys. Paid tiers of the major providers state they
# do not train on API traffic by default, but this routes through OpenRouter as
# a broker, and OpenRouter's own logging is governed by the *account's* privacy
# setting, not by which model was chosen. Its API exposes may_train_on_data /
# may_log_prompts / data_policy per provider and returns null for all of them
# (checked 2026-09-13), so cost tier is a proxy, not a verified guarantee.
#
# Set ALLOW_FREE_MODELS_WITH_FILES=1 to send uploads to free endpoints anyway.
# If drawings genuinely must not leave, neither setting is the answer — that
# needs a zero-retention agreement direct with a provider, or self-hosting.
ALLOW_FREE_MODELS_WITH_FILES: bool = _env_flag("ALLOW_FREE_MODELS_WITH_FILES")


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


def _free_alternatives(
    task_type: str,
    needs_tools: bool,
    needs_vision: bool,
    exclude: Optional[set] = None,
) -> List[str]:
    """Free models that can actually serve this request, best-first.

    Ordered by the configured chain for the task so the curated preference wins,
    then any remaining free model in registry order. Retired slugs and models
    missing a required capability are dropped.
    """
    exclude = exclude or set()
    ordered: List[str] = []

    for slug in _CHAINS.get(task_type, []):
        key = _resolve_slug_to_key(slug)
        if key and key not in ordered:
            ordered.append(key)
    for key in AVAILABLE_MODELS:
        if key not in ordered:
            ordered.append(key)

    out = []
    for key in ordered:
        cfg = AVAILABLE_MODELS.get(key)
        if cfg is None or cfg.retired or cfg.cost_tier != "free" or key in exclude:
            continue
        if needs_vision and not cfg.supports_vision:
            continue
        if needs_tools and not cfg.supports_tools:
            continue
        out.append(key)
    return out


def _pick_free_alternative(
    task_type: str,
    needs_tools: bool,
    needs_vision: bool,
    exclude: Optional[set] = None,
) -> Optional[str]:
    alternatives = _free_alternatives(task_type, needs_tools, needs_vision, exclude)
    return alternatives[0] if alternatives else None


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
        # Free slugs rotate/retire without notice: OpenRouter answers 404
        # ("unavailable for free" / "No endpoints found") or 403 (harness-only).
        "404", "403", "no endpoints found", "unavailable for free",
    ])


# Parsed + validated once at import time (needs _resolve_slug_to_key above)
_CHAINS: Dict[str, List[str]] = _load_chains()
_validate_chains(_DEFAULT_CHAINS, "default")  # logs errors if the registry drifts


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def route_chat(
    task_type: str,
    needs_tools: bool,
    needs_vision: bool,
    has_customer_files: bool,
    requested_model: str,
    force_premium: bool = False,
    allow_paid: bool = True,
    **chat_kwargs: Any,
) -> Tuple[Dict[str, Any], str]:
    """Route a chat request, returning (response_dict, served_model_key).

    allow_paid=False (non-paying user) routes exclusively through free models
    via _route_free_only — no paid model is ever called, regardless of
    ENABLE_FREE_MODELS, requested_model, or force_premium.

    Passthrough (byte-identical behaviour) when:
      • ENABLE_FREE_MODELS is off, OR
      • the caller explicitly requested a non-default model, OR
      • force_premium is set (complex generations, e.g. multi-part
        assemblies/mechanisms, that free models reliably mangle).

    In passthrough mode the call is a direct single openrouter_chat call with no
    internal retry; callers that want retry wrap this in call_with_retry themselves.
    """
    if not allow_paid:
        return _route_free_only(
            task_type, needs_tools, needs_vision, requested_model, **chat_kwargs
        )

    default_model = get_default_model()

    # ------------------------------------------------------------------
    # Passthrough branch
    # ------------------------------------------------------------------
    if not ENABLE_FREE_MODELS or requested_model != default_model or force_premium:
        if force_premium and ENABLE_FREE_MODELS:
            logger.info("model_router: force_premium — skipping free chain for task=%s", task_type)
        serve_key = requested_model
        cfg = AVAILABLE_MODELS.get(requested_model)
        # Someone who picks a free model is making a cost decision. Substituting
        # a paid model behind their back spends money they asked not to spend,
        # and the resulting billing error names a model they never chose. So a
        # free choice may only ever be swapped for another free model.
        user_picked_free = cfg is not None and cfg.cost_tier == "free"

        if cfg is not None:
            if needs_vision and not cfg.supports_vision:
                # Text-only model can't accept image input (OpenRouter 404s:
                # "No endpoints found that support image input").
                replacement = _pick_free_alternative(
                    task_type, needs_tools, needs_vision, exclude={requested_model}
                ) if user_picked_free else default_model
                logger.warning(
                    "model_router: %s does not support vision — serving image "
                    "request with %s instead", requested_model, replacement,
                )
                if replacement is None:
                    raise FreeModelsBusyError(
                        f"{requested_model} cannot read images, and no free "
                        "model that can is currently available. Pick a "
                        "vision-capable model, or retry shortly."
                    )
                serve_key = replacement
            elif (
                has_customer_files
                and cfg.cost_tier == "free"
                and not ALLOW_FREE_MODELS_WITH_FILES
            ):
                # Privacy rule: free endpoints may train on prompts, so customer
                # files go to paid no-training endpoints. This is the one case
                # where a free choice does become paid — confidentiality wins —
                # and it is reported back rather than only logged.
                logger.warning(
                    "model_router: %s is a free endpoint — customer files "
                    "rerouted to %s (privacy rule; set "
                    "ALLOW_FREE_MODELS_WITH_FILES=1 to allow free endpoints)",
                    requested_model, default_model,
                )
                serve_key = default_model

        # Free endpoints are shared upstream pools that flake with 429/5xx.
        # Walk the free alternatives before giving up; only a request that was
        # not an explicit free choice may land on the paid default.
        candidates = [serve_key]
        serve_cfg = AVAILABLE_MODELS.get(serve_key)
        if serve_cfg is not None and serve_cfg.cost_tier == "free":
            candidates += _free_alternatives(
                task_type, needs_tools, needs_vision, exclude={serve_key}
            )
            if not user_picked_free and default_model not in candidates:
                candidates.append(default_model)

        last_exc: Optional[Exception] = None
        for index, candidate in enumerate(candidates):
            is_last = index == len(candidates) - 1
            try:
                resp = openrouter_chat(model_key=candidate, **chat_kwargs)
            except Exception as exc:
                last_exc = exc
                if not is_last and _is_skippable_error(exc):
                    logger.warning(
                        "model_router: %s failed transiently (%s) — trying %s",
                        candidate, str(exc)[:120], candidates[index + 1],
                    )
                    continue
                if (
                    isinstance(exc, OpenRouterError)
                    and candidate != requested_model
                    and exc.status_code == 402
                ):
                    # Billing failure on a model the user did not choose is
                    # baffling without saying why it was used.
                    raise OpenRouterError(
                        f"{exc} (Your request used {candidate} rather than the "
                        f"free {requested_model}, because uploaded files are "
                        "not sent to free endpoints that may train on them. Set "
                        "ALLOW_FREE_MODELS_WITH_FILES=1 to allow it, or top up "
                        "the provider account.)",
                        status_code=exc.status_code,
                        reason=exc.reason,
                        retry_after=exc.retry_after,
                        transient=exc.transient,
                    ) from exc
                raise
            # OpenRouter sometimes returns 200 with an error body instead of raising
            if (
                not is_last
                and isinstance(resp, dict)
                and resp.get("error")
                and _is_skippable_error(ValueError(str(resp["error"])))
            ):
                logger.warning(
                    "model_router: %s returned error body (%s) — trying %s",
                    candidate, str(resp["error"])[:120], candidates[index + 1],
                )
                continue
            return resp, candidate

        # Every candidate flaked. For an explicit free choice that means the
        # free pools are busy, not that anything should be billed.
        if user_picked_free:
            raise FreeModelsBusyError(
                f"The free models are all busy right now (tried "
                f"{', '.join(candidates)}). Retry in a moment, or pick a paid "
                "model."
            )
        raise last_exc  # type: ignore[misc]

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


def _route_free_only(
    task_type: str,
    needs_tools: bool,
    needs_vision: bool,
    requested_model: str,
    **chat_kwargs: Any,
) -> Tuple[Dict[str, Any], str]:
    """Serve a non-paying user's request using ONLY cost_tier=='free' models.

    Differences from the paid chain walk (deliberate, per product decision):
      • Paid chain terminals are filtered out — never called.
      • The privacy rule (has_customer_files skips free models) does not apply:
        free-tier uploads go to free endpoints; the privacy guarantee is a paid
        feature.
      • force_premium never reaches this path — assembly requests degrade to the
        best free model instead of escalating.
      • A paid requested_model is ignored (endpoints already 402 explicit paid
        requests; this guards internal callers with hardcoded premium defaults).
      • The last surviving free model gets retry/backoff (the role the paid
        terminal plays in the paid walk). Exhaustion raises FreeModelsBusyError
        (503) — never a silent paid fallback.
    """
    chain_slugs: List[str] = _CHAINS.get(task_type, _CHAINS.get("code_gen", []))

    candidates: List[str] = []
    for slug in chain_slugs:
        key = _resolve_slug_to_key(slug)
        if key is None:
            logger.warning("model_router: unknown slug %r — skipping", slug)
            continue
        if AVAILABLE_MODELS[key].cost_tier != "free":
            continue  # paid terminal — not for free-tier users
        if key not in candidates:
            candidates.append(key)

    # A free requested_model is honoured first; a paid one is ignored.
    req_key = _resolve_slug_to_key(requested_model) if requested_model else None
    if req_key is not None:
        if AVAILABLE_MODELS[req_key].cost_tier == "free":
            if req_key in candidates:
                candidates.remove(req_key)
            candidates.insert(0, req_key)
        else:
            logger.warning(
                "model_router: paid model %s requested without entitlement — "
                "routing to free chain instead", req_key,
            )

    # Capability filter up front so we know which candidate is truly last.
    capable: List[str] = []
    for key in candidates:
        skip_reason = _capability_skip_reason(key, needs_tools, needs_vision)
        if skip_reason:
            logger.debug("model_router: skipping %s — %s", key, skip_reason)
            continue
        capable.append(key)

    if not capable:
        raise FreeModelsBusyError(
            detail="No free model supports this request type. "
                   "Upgrade to Pro to access premium models.",
        )

    attempts = 0
    for i, model_key in enumerate(capable):
        is_last = i == len(capable) - 1
        attempts += 1
        try:
            if is_last:
                # Shorter backoff than the paid terminal (2 retries, 1s base →
                # ≤3s sleep): the chain already walked several free models, and
                # time.sleep here blocks a shared threadpool worker.
                def _call(mk: str = model_key) -> Dict[str, Any]:
                    return openrouter_chat(model_key=mk, **chat_kwargs)
                resp = _retry_terminal(_call, max_retries=2, base_delay=1.0)
            else:
                resp = openrouter_chat(model_key=model_key, **chat_kwargs)
        except Exception as exc:
            if _is_skippable_error(exc):
                logger.info(
                    "model_router: free-only skip %s on error: %s",
                    model_key, str(exc)[:120],
                )
                continue
            raise
        # OpenRouter sometimes returns 200 with an error body instead of raising
        if isinstance(resp, dict) and resp.get("error") \
                and _is_skippable_error(ValueError(str(resp["error"]))):
            logger.info(
                "model_router: free-only skip %s on error body: %s",
                model_key, str(resp["error"])[:120],
            )
            continue
        logger.info(
            "model_router: served_by=%s task=%s attempts=%d (free-only)",
            model_key, task_type, attempts,
        )
        return resp, model_key

    logger.warning(
        "model_router: free-only chain exhausted for task=%s after %d attempts",
        task_type, attempts,
    )
    raise FreeModelsBusyError()
