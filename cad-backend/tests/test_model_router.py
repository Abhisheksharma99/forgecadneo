"""
Tests for app/ai/model_router.py — P7.2

Run with:
    conda run -n forgecad python -m pytest tests/test_model_router.py -q -p no:warnings
"""

import logging
import pytest
from unittest.mock import patch, MagicMock, call


# ---------------------------------------------------------------------------
# Helpers — minimal fake response and error factory
# ---------------------------------------------------------------------------

def _ok_response(served_id: str = "test/model") -> dict:
    return {
        "choices": [{"message": {"content": "cube([1,1,1]);"}, "finish_reason": "stop"}],
        "usage": {},
        "model": served_id,
    }


def _error(code: int = 429, text: str = "Too Many Requests") -> Exception:
    return ValueError(f"OpenRouter API error ({code}): {text}")


# ---------------------------------------------------------------------------
# Test 1 — Flag-off passthrough: ENABLE_FREE_MODELS=False → single call with
#          requested model, byte-identical to the current pre-P7 behaviour.
# ---------------------------------------------------------------------------

def test_flag_off_passthrough():
    """When ENABLE_FREE_MODELS is off, route_chat calls openrouter_chat exactly once
    with the requested model and does not touch the chain at all."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="claude-sonnet-4.6",
            messages=[{"role": "user", "content": "hello"}],
        )

    assert resp == fake_resp
    assert served == "claude-sonnet-4.6"
    mock_chat.assert_called_once_with(
        model_key="claude-sonnet-4.6",
        messages=[{"role": "user", "content": "hello"}],
    )


# ---------------------------------------------------------------------------
# Test 2 — Explicit non-default model → passthrough regardless of flag.
# ---------------------------------------------------------------------------

def test_explicit_model_passthrough():
    """User explicitly chose a non-default model → passthrough even when flag is on."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="gpt-5.5",  # not the default
            messages=[{"role": "user", "content": "hi"}],
        )

    assert served == "gpt-5.5"
    mock_chat.assert_called_once_with(
        model_key="gpt-5.5",
        messages=[{"role": "user", "content": "hi"}],
    )


# ---------------------------------------------------------------------------
# Test 3 — 429 fallthrough: slug1 raises 429, slug2 serves successfully.
#          No sleep should occur between free-slug skips.
# ---------------------------------------------------------------------------

def test_429_fallthrough_no_sleep():
    """A 429 on a free slug causes immediate skip to the next slug with no sleep."""
    from app.ai import model_router

    ok_resp = _ok_response()

    call_count = 0

    def mock_chat(model_key: str, **kwargs) -> dict:
        nonlocal call_count
        call_count += 1
        if model_key == "qwen3-coder-free":
            raise _error(429)
        return ok_resp

    minimal_chain = {
        "code_gen": [
            "qwen/qwen3-coder:free",
            "openai/gpt-oss-120b:free",
        ]
    }

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "_CHAINS", minimal_chain), \
         patch.object(model_router, "openrouter_chat", side_effect=mock_chat), \
         patch("app.ai.model_router.time") as mock_time:

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=False,
            needs_vision=False,
            has_customer_files=False,
            requested_model="claude-sonnet-4.6",
            messages=[{"role": "user", "content": "test"}],
        )

    assert served == "gpt-oss-120b-free"
    assert resp == ok_resp
    # No sleep for free-slug skip
    mock_time.sleep.assert_not_called()
    assert call_count == 2


# ---------------------------------------------------------------------------
# Test 4 — Privacy rule: customer files never hit free slugs.
# ---------------------------------------------------------------------------

def test_privacy_rule_customer_files():
    """has_customer_files=True must not send the request to any free model."""
    from app.ai import model_router

    ok_resp = _ok_response()
    called_with = []

    def mock_chat(model_key: str, **kwargs) -> dict:
        called_with.append(model_key)
        return ok_resp

    # Chain has two free models + one cheap terminal
    minimal_chain = {
        "vision": [
            "nvidia/nemotron-nano-12b-v2-vl:free",
            "google/gemma-4-31b-it:free",
            "qwen/qwen3-vl-30b-a3b-instruct",  # cheap terminal
        ]
    }

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "_CHAINS", minimal_chain), \
         patch.object(model_router, "openrouter_chat", side_effect=mock_chat):

        resp, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,   # <-- privacy rule trigger
            requested_model="claude-sonnet-4.6",
            messages=[{"role": "user", "content": "analyze image"}],
        )

    # Only the cheap terminal must have been called
    assert all("free" not in mk for mk in called_with), (
        f"Free model was called despite customer files: {called_with}"
    )
    assert served == "qwen3-vl-30b-cheap"


# ---------------------------------------------------------------------------
# Test 5 — Capability skip: tools-lacking model is skipped when needs_tools=True.
# ---------------------------------------------------------------------------

def test_capability_skip_tools():
    """Models with supports_tools=False are skipped when needs_tools=True."""
    from app.ai import model_router

    ok_resp = _ok_response()
    called_with = []

    def mock_chat(model_key: str, **kwargs) -> dict:
        called_with.append(model_key)
        return ok_resp

    # nemotron-super-120b-free has supports_tools=False; gpt-oss-120b-free has supports_tools=True
    minimal_chain = {
        "code_gen": [
            "nvidia/nemotron-3-super-120b-a12b:free",  # supports_tools=False
            "openai/gpt-oss-120b:free",                 # supports_tools=True
        ]
    }

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "_CHAINS", minimal_chain), \
         patch.object(model_router, "openrouter_chat", side_effect=mock_chat):

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="claude-sonnet-4.6",
            messages=[{"role": "user", "content": "build model"}],
        )

    # nemotron-super must NOT have been called
    assert "nemotron-super-120b-free" not in called_with
    assert served == "gpt-oss-120b-free"


# ---------------------------------------------------------------------------
# Test 6 — Unknown-slug skip with warning.
# ---------------------------------------------------------------------------

def test_unknown_slug_skip_with_warning(caplog):
    """Slugs that don't resolve to any AVAILABLE_MODELS entry emit a warning and are skipped."""
    from app.ai import model_router

    ok_resp = _ok_response()

    minimal_chain = {
        "code_gen": [
            "totally/made-up-model:free",       # unknown slug
            "openai/gpt-oss-120b:free",          # valid
        ]
    }

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "_CHAINS", minimal_chain), \
         patch.object(model_router, "openrouter_chat", return_value=ok_resp):

        with caplog.at_level(logging.WARNING, logger="app.ai.model_router"):
            resp, served = model_router.route_chat(
                task_type="code_gen",
                needs_tools=False,
                needs_vision=False,
                has_customer_files=False,
                requested_model="claude-sonnet-4.6",
                messages=[{"role": "user", "content": "test"}],
            )

    assert served == "gpt-oss-120b-free"
    assert any("unknown slug" in r.message for r in caplog.records), (
        "Expected a warning about unknown slug"
    )


# ---------------------------------------------------------------------------
# Test 7 — Terminal retry wrapper: cheap terminal gets exponential backoff.
# ---------------------------------------------------------------------------

def test_terminal_retry_wrapper():
    """The cheap paid terminal is retried with backoff on 429/5xx; free slugs are not."""
    from app.ai import model_router

    ok_resp = _ok_response()
    terminal_attempts = 0

    def mock_chat(model_key: str, **kwargs) -> dict:
        nonlocal terminal_attempts
        if model_key == "deepseek-v4-flash":
            terminal_attempts += 1
            if terminal_attempts < 2:
                raise _error(429)
            return ok_resp
        raise _error(429)  # all free slugs fail

    minimal_chain = {
        "code_gen": [
            "qwen/qwen3-coder:free",         # will fail → skip
            "deepseek/deepseek-v4-flash",    # cheap terminal, should retry
        ]
    }

    sleep_calls = []

    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "_CHAINS", minimal_chain), \
         patch.object(model_router, "openrouter_chat", side_effect=mock_chat), \
         patch("app.ai.model_router.time") as mock_time:

        mock_time.sleep.side_effect = lambda s: sleep_calls.append(s)

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=False,
            needs_vision=False,
            has_customer_files=False,
            requested_model="claude-sonnet-4.6",
            messages=[{"role": "user", "content": "test"}],
        )

    assert served == "deepseek-v4-flash"
    assert resp == ok_resp
    assert terminal_attempts == 2         # failed once, succeeded on retry
    assert len(sleep_calls) == 1          # one backoff sleep for the terminal
    assert sleep_calls[0] == 2.0          # base_delay=2.0, attempt 0 → 2 * 2^0 = 2


# ---------------------------------------------------------------------------
# Passthrough guards (2026-07-10): an explicitly requested model must never
# receive a request it cannot serve.  Owner-reported bug: image request sent
# to nemotron-super-120b-free → OpenRouter 404 "No endpoints found that
# support image input".
# ---------------------------------------------------------------------------

def test_passthrough_vision_reroute():
    """Image request + text-only requested model → served by the default model."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        _, served = model_router.route_chat(
            task_type="vision",
            needs_tools=True,
            needs_vision=True,
            has_customer_files=True,
            requested_model="nemotron-super-120b-free",  # supports_vision=False
            messages=[],
        )

    assert served == "claude-sonnet-4.6"
    mock_chat.assert_called_once_with(model_key="claude-sonnet-4.6", messages=[])


def test_passthrough_privacy_reroute():
    """Customer files + free vision model → rerouted to paid default (privacy)."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        _, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,
            requested_model="nemotron-nano-vl-free",  # vision OK but cost_tier=free
            messages=[],
        )

    assert served == "claude-sonnet-4.6"
    mock_chat.assert_called_once_with(model_key="claude-sonnet-4.6", messages=[])


def test_passthrough_text_only_untouched():
    """Text-only request on an explicitly chosen free model still passes through."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        _, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="nemotron-super-120b-free",
            messages=[],
        )

    assert served == "nemotron-super-120b-free"
    mock_chat.assert_called_once_with(model_key="nemotron-super-120b-free", messages=[])


def test_passthrough_unknown_model_unchanged():
    """A requested model not in the registry passes through verbatim (no crash)."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "openrouter_chat", return_value=fake_resp) as mock_chat:

        _, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,
            requested_model="some-future-model",
            messages=[],
        )

    assert served == "some-future-model"
    mock_chat.assert_called_once_with(model_key="some-future-model", messages=[])


# ---------------------------------------------------------------------------
# Passthrough free-model fallback (2026-07-10): owner-reported 429 —
# "openai/gpt-oss-120b:free is temporarily rate-limited upstream" killed the
# generation. An explicitly requested FREE model that fails transiently must
# be served by the default model instead of failing.
# ---------------------------------------------------------------------------

def test_passthrough_free_429_falls_back_to_default():
    from app.ai import model_router

    fake_resp = _ok_response()
    calls = []

    def _chat(model_key, **kw):
        calls.append(model_key)
        if model_key == "gpt-oss-120b-free":
            raise _error(429, "gpt-oss-120b:free is temporarily rate-limited upstream")
        return fake_resp

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=_chat):

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="gpt-oss-120b-free",
            messages=[],
        )

    assert served == "claude-sonnet-4.6"
    assert resp == fake_resp
    assert calls == ["gpt-oss-120b-free", "claude-sonnet-4.6"]


def test_passthrough_free_error_body_falls_back():
    """OpenRouter sometimes returns 200 with an error body instead of raising."""
    from app.ai import model_router

    fake_resp = _ok_response()
    error_body = {"error": {"message": "Provider returned error", "code": 429}}
    calls = []

    def _chat(model_key, **kw):
        calls.append(model_key)
        return error_body if model_key == "gpt-oss-120b-free" else fake_resp

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=_chat):

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="gpt-oss-120b-free",
            messages=[],
        )

    assert served == "claude-sonnet-4.6"
    assert resp == fake_resp
    assert calls == ["gpt-oss-120b-free", "claude-sonnet-4.6"]


def test_passthrough_premium_429_propagates():
    """No fallback for paid models — their errors are meaningful."""
    from app.ai import model_router

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat",
                      side_effect=_error(429, "rate limited")):

        with pytest.raises(ValueError):
            model_router.route_chat(
                task_type="code_gen",
                needs_tools=True,
                needs_vision=False,
                has_customer_files=False,
                requested_model="gpt-5.5",
                messages=[],
            )


def test_passthrough_free_non_transient_propagates():
    """A 401/400-class error on a free model is NOT swallowed by fallback."""
    from app.ai import model_router

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat",
                      side_effect=_error(401, "invalid api key")):

        with pytest.raises(ValueError):
            model_router.route_chat(
                task_type="code_gen",
                needs_tools=True,
                needs_vision=False,
                has_customer_files=False,
                requested_model="gpt-oss-120b-free",
                messages=[],
            )
