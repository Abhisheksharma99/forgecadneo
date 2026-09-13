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
        if model_key == "glm-5.2-free":
            raise _error(429)
        return ok_resp

    minimal_chain = {
        "code_gen": [
            "z-ai/glm-5.2:free",
            "nvidia/nemotron-3-ultra-550b-a55b:free",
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

    assert served == "nemotron-ultra-550b-free"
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

    # nemotron-super-120b-free has supports_tools=False; nemotron-ultra-550b-free has supports_tools=True
    minimal_chain = {
        "code_gen": [
            "nvidia/nemotron-3-super-120b-a12b:free",  # supports_tools=False
            "nvidia/nemotron-3-ultra-550b-a55b:free",                 # supports_tools=True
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
    assert served == "nemotron-ultra-550b-free"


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
            "nvidia/nemotron-3-ultra-550b-a55b:free",          # valid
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

    assert served == "nemotron-ultra-550b-free"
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
            "z-ai/glm-5.2:free",         # will fail → skip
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
    """Image request + text-only FREE model → a free vision model, not a paid one.

    Substituting the paid default here is what billed users who deliberately
    picked a free model, then reported the failure against a model they never
    chose."""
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

    assert model_router.AVAILABLE_MODELS[served].cost_tier == "free"
    assert model_router.AVAILABLE_MODELS[served].supports_vision
    mock_chat.assert_called_once_with(model_key=served, messages=[])


def test_passthrough_privacy_reroute():
    """Customer files + free vision model → rerouted to paid default (privacy).

    The flag is pinned rather than read from the environment: ALLOW_FREE_MODELS_
    WITH_FILES is a deployment choice, and this test is about the rule itself."""
    from app.ai import model_router

    fake_resp = _ok_response()

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "ALLOW_FREE_MODELS_WITH_FILES", False), \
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
# "nvidia/nemotron-3-ultra-550b-a55b:free is temporarily rate-limited upstream" killed the
# generation. An explicitly requested FREE model that fails transiently must
# be served by the default model instead of failing.
# ---------------------------------------------------------------------------

def test_passthrough_free_429_falls_back_to_another_free_model():
    from app.ai import model_router

    fake_resp = _ok_response()
    calls = []

    def _chat(model_key, **kw):
        calls.append(model_key)
        if model_key == "nemotron-ultra-550b-free":
            raise _error(429, "nemotron-3-ultra-550b-a55b:free is temporarily rate-limited upstream")
        return fake_resp

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=_chat):

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="nemotron-ultra-550b-free",
            messages=[],
        )

    # A rate-limited free endpoint must not silently become a paid one.
    assert model_router.AVAILABLE_MODELS[served].cost_tier == "free"
    assert resp == fake_resp
    assert calls[0] == "nemotron-ultra-550b-free"
    assert "claude-sonnet-4.6" not in calls


def test_passthrough_free_error_body_falls_back():
    """OpenRouter sometimes returns 200 with an error body instead of raising."""
    from app.ai import model_router

    fake_resp = _ok_response()
    error_body = {"error": {"message": "Provider returned error", "code": 429}}
    calls = []

    def _chat(model_key, **kw):
        calls.append(model_key)
        return error_body if model_key == "nemotron-ultra-550b-free" else fake_resp

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=_chat):

        resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=True,
            needs_vision=False,
            has_customer_files=False,
            requested_model="nemotron-ultra-550b-free",
            messages=[],
        )

    # A rate-limited free endpoint must not silently become a paid one.
    assert model_router.AVAILABLE_MODELS[served].cost_tier == "free"
    assert resp == fake_resp
    assert calls[0] == "nemotron-ultra-550b-free"
    assert "claude-sonnet-4.6" not in calls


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
                requested_model="nemotron-ultra-550b-free",
                messages=[],
            )


# ===========================================================================
# Paywall — allow_paid=False routes exclusively through free models
# ===========================================================================

def _capture_chat(calls, ok_resp=None, fail_keys=()):
    """Factory: openrouter_chat mock that records model keys and optionally fails."""
    ok_resp = ok_resp or _ok_response()

    def _chat(model_key, **kwargs):
        calls.append(model_key)
        if model_key in fail_keys:
            raise _error(429, f"{model_key} rate-limited")
        return ok_resp
    return _chat


def test_free_only_never_calls_paid():
    """allow_paid=False: only cost_tier=='free' models attempted; the paid chain
    terminal (deepseek-v4-flash) is never called; behaviour identical whether
    ENABLE_FREE_MODELS is on or off."""
    from app.ai import model_router
    from app.ai.multi_model_client import AVAILABLE_MODELS

    for flag in (False, True):
        calls = []
        with patch.object(model_router, "ENABLE_FREE_MODELS", flag), \
             patch.object(model_router, "openrouter_chat", side_effect=_capture_chat(calls)):

            resp, served = model_router.route_chat(
                task_type="code_gen",
                needs_tools=True,
                needs_vision=False,
                has_customer_files=False,
                requested_model="claude-sonnet-4.6",
                allow_paid=False,
                messages=[],
            )

        assert AVAILABLE_MODELS[served].cost_tier == "free"
        for key in calls:
            assert AVAILABLE_MODELS[key].cost_tier == "free", f"paid model {key} called"


def test_free_only_force_premium_ignored():
    """allow_paid=False: force_premium (assembly escalation) must not escalate
    to a paid model."""
    from app.ai import model_router
    from app.ai.multi_model_client import AVAILABLE_MODELS

    calls = []
    with patch.object(model_router, "ENABLE_FREE_MODELS", True), \
         patch.object(model_router, "openrouter_chat", side_effect=_capture_chat(calls)):

        _resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=False,
            needs_vision=False,
            has_customer_files=False,
            requested_model="claude-sonnet-4.6",
            force_premium=True,
            allow_paid=False,
            messages=[],
        )

    assert AVAILABLE_MODELS[served].cost_tier == "free"


def test_free_only_privacy_rule_relaxed():
    """allow_paid=False: has_customer_files must NOT skip free models (free-tier
    uploads go to free endpoints per product decision)."""
    from app.ai import model_router
    from app.ai.multi_model_client import AVAILABLE_MODELS

    calls = []
    with patch.object(model_router, "openrouter_chat", side_effect=_capture_chat(calls)):
        _resp, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,
            requested_model="claude-sonnet-4.6",
            allow_paid=False,
            messages=[],
        )

    assert AVAILABLE_MODELS[served].cost_tier == "free"
    assert AVAILABLE_MODELS[served].supports_vision


def test_free_only_requested_free_model_first():
    """allow_paid=False + explicitly requested free model → tried first."""
    from app.ai import model_router

    calls = []
    with patch.object(model_router, "openrouter_chat", side_effect=_capture_chat(calls)):
        _resp, served = model_router.route_chat(
            task_type="code_gen",
            needs_tools=False,
            needs_vision=False,
            has_customer_files=False,
            requested_model="laguna-s-free",
            allow_paid=False,
            messages=[],
        )

    assert served == "laguna-s-free"
    assert calls[0] == "laguna-s-free"


def test_free_only_last_model_gets_backoff():
    """allow_paid=False: all free models fail transiently → the LAST free model
    is retried with backoff before giving up."""
    from app.ai import model_router
    from app.ai.multi_model_client import AVAILABLE_MODELS

    free_keys = [
        k for k in AVAILABLE_MODELS
        if AVAILABLE_MODELS[k].cost_tier == "free"
    ]
    calls = []

    with patch.object(model_router, "openrouter_chat",
                      side_effect=_capture_chat(calls, fail_keys=set(free_keys))), \
         patch("app.ai.model_router.time.sleep") as mock_sleep:

        with pytest.raises(model_router.FreeModelsBusyError) as exc_info:
            model_router.route_chat(
                task_type="code_gen",
                needs_tools=True,
                needs_vision=False,
                has_customer_files=False,
                requested_model="claude-sonnet-4.6",
                allow_paid=False,
                messages=[],
            )

    assert exc_info.value.status_code == 503
    # Last surviving model retried 2 extra times with short sleeps between
    assert mock_sleep.call_count == 2
    last_key = calls[-1]
    assert calls.count(last_key) == 3  # 1 initial + 2 retries
    # No paid model ever attempted
    for key in calls:
        assert AVAILABLE_MODELS[key].cost_tier == "free"


def test_free_only_no_capable_model_503():
    """allow_paid=False with a requirement no free model can meet → 503, no calls."""
    from app.ai import model_router

    calls = []
    with patch.object(model_router, "openrouter_chat", side_effect=_capture_chat(calls)), \
         patch.object(model_router, "_CHAINS", {"code_gen": ["deepseek/deepseek-v4-flash"]}):

        with pytest.raises(model_router.FreeModelsBusyError) as exc_info:
            model_router.route_chat(
                task_type="code_gen",
                needs_tools=True,
                needs_vision=False,
                has_customer_files=False,
                requested_model="claude-sonnet-4.6",
                allow_paid=False,
                messages=[],
            )

    assert exc_info.value.status_code == 503
    assert calls == []


# ===========================================================================
# Entitlement helper — user_can_use_paid_models
# ===========================================================================

def _fake_user(tier="free", is_admin=False):
    u = MagicMock()
    u.subscription_tier = tier
    u.is_admin = is_admin
    u.id = "u1"
    u.openrouter_key_encrypted = None  # MagicMock attrs are truthy by default
    u.openrouter_key_last4 = None
    return u


def test_entitlement_tiers():
    from app.dependencies import credits as dep

    db = MagicMock()
    with patch.object(dep, "_get_org_and_membership", return_value=(None, None)):
        assert dep.user_can_use_paid_models(db, _fake_user("free")) is False
        assert dep.user_can_use_paid_models(db, _fake_user("pro")) is True
        assert dep.user_can_use_paid_models(db, _fake_user("enterprise")) is True
        assert dep.user_can_use_paid_models(db, _fake_user("free", is_admin=True)) is True


def test_entitlement_org_credits():
    from app.dependencies import credits as dep

    db = MagicMock()
    org = MagicMock()
    org.total_credits, org.used_credits = 100, 40
    with patch.object(dep, "_get_org_and_membership", return_value=(org, MagicMock())):
        assert dep.user_can_use_paid_models(db, _fake_user("free")) is True

    org.used_credits = 100  # exhausted pool
    with patch.object(dep, "_get_org_and_membership", return_value=(org, MagicMock())):
        assert dep.user_can_use_paid_models(db, _fake_user("free")) is False


def test_assert_model_allowed_402():
    from fastapi import HTTPException
    from app.dependencies import credits as dep

    db = MagicMock()
    with patch.object(dep, "_get_org_and_membership", return_value=(None, None)):
        # Free user + paid model → 402
        with pytest.raises(HTTPException) as exc_info:
            dep.assert_model_allowed(db, _fake_user("free"), "claude-sonnet-5")
        assert exc_info.value.status_code == 402

        # Free user + free model → ok, allow_paid False
        assert dep.assert_model_allowed(db, _fake_user("free"), "glm-5.2-free") is False
        # Free user + no model → ok
        assert dep.assert_model_allowed(db, _fake_user("free"), None) is False
        # Free user + unknown model → no 402 here (downstream validates)
        assert dep.assert_model_allowed(db, _fake_user("free"), "no-such-model") is False
        # Pro user + paid model → ok
        assert dep.assert_model_allowed(db, _fake_user("pro"), "claude-opus-5") is True


# ===========================================================================
# Catalog sanity
# ===========================================================================

def test_catalog_sanity():
    from app.ai.model_router import _DEFAULT_CHAINS, _resolve_slug_to_key
    from app.ai.multi_model_client import (
        AVAILABLE_MODELS,
        get_free_default_model,
    )

    # Dead slugs removed
    assert "qwen3-coder-free" not in AVAILABLE_MODELS
    assert "gpt-oss-120b-free" not in AVAILABLE_MODELS

    for task, chain in _DEFAULT_CHAINS.items():
        keys = [_resolve_slug_to_key(s) for s in chain]
        assert all(keys), f"unresolvable slug in {task} chain"
        free = [k for k in keys if AVAILABLE_MODELS[k].cost_tier == "free"]
        assert free, f"no free models in {task} chain"
        assert any(AVAILABLE_MODELS[k].supports_tools for k in free), \
            f"no tools-capable free model in {task} chain"

    # Free default resolves to an actual free model
    fd = get_free_default_model()
    assert AVAILABLE_MODELS[fd].cost_tier == "free"


def test_chat_refine_dependency_is_check_only():
    """P0 regression: require_credit_chat_refine must NOT deduct/write — a 402
    from the model gate after it must not cost the user anything."""
    from app.dependencies import credits as dep

    db = MagicMock()
    user = _fake_user("free")
    request = MagicMock()
    request.path_params = {"session_id": "s1"}
    request.query_params = {}

    with patch.object(dep, "should_skip_credit_for_refinement", return_value=True):
        result = dep.require_credit_chat_refine.__wrapped__(request, user, db) \
            if hasattr(dep.require_credit_chat_refine, "__wrapped__") \
            else dep.require_credit_chat_refine(request, user, db)

    assert result is user
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_deduct_credit_for_chat_refine_free_allowance():
    """Post-success deduction records a 0-amount free_refinement tx while the
    allowance lasts."""
    from app.dependencies import credits as dep

    db = MagicMock()
    user = _fake_user("free")

    with patch.object(dep, "should_skip_credit_for_refinement", return_value=True):
        dep.deduct_credit_for_chat_refine(db, user, session_id="s1")

    db.add.assert_called_once()
    db.commit.assert_called_once()


# ===========================================================================
# BYOK — user's own OpenRouter key unlocks models and skips credits
# ===========================================================================

def _byok_user(tier="free"):
    from app.core.crypto import encrypt_secret
    u = _fake_user(tier)
    u.openrouter_key_encrypted = encrypt_secret("sk-or-v1-user-own-key")
    u.openrouter_key_last4 = "-key"
    return u


def test_byok_unlocks_paid_models_and_sets_context_key():
    from app.dependencies import credits as dep
    from app.ai import multi_model_client as mmc

    db = MagicMock()
    user = _byok_user("free")
    with patch.object(dep, "_get_org_and_membership", return_value=(None, None)):
        assert dep.user_can_use_paid_models(db, user) is True
        # Explicit paid model → no 402, and the contextvar carries the user key
        assert dep.assert_model_allowed(db, user, "claude-opus-5") is True
    assert mmc.get_openrouter_key() == "sk-or-v1-user-own-key"
    mmc.set_byok_key(None)  # reset context for other tests


def test_byok_skips_credit_deduction():
    from app.dependencies import credits as dep

    db = MagicMock()
    user = _byok_user("free")
    dep.deduct_credit_for_user(db, user, session_id="s1")
    dep.deduct_credit_for_chat_refine(db, user, session_id="s1")
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_byok_undecryptable_key_counts_as_absent():
    from app.dependencies import credits as dep

    db = MagicMock()
    user = _fake_user("free")
    user.openrouter_key_encrypted = "not-valid-fernet"
    with patch.object(dep, "_get_org_and_membership", return_value=(None, None)):
        assert dep.user_has_byok(user) is False
        assert dep.user_can_use_paid_models(db, user) is False


# ---------------------------------------------------------------------------
# ALLOW_FREE_MODELS_WITH_FILES — the privacy reroute is an opt-out, and it must
# explain itself when it causes a billing failure.
# ---------------------------------------------------------------------------

def test_privacy_reroute_can_be_opted_out():
    """With the flag on, an uploaded drawing stays on the chosen free model."""
    from app.ai import model_router

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "ALLOW_FREE_MODELS_WITH_FILES", True), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=_ok_response()):

        _, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,
            requested_model="nemotron-omni-30b-free",
            messages=[],
        )

    assert served == "nemotron-omni-30b-free"


def test_privacy_reroute_is_the_default():
    """Without the flag, confidentiality wins and a paid model serves the file."""
    from app.ai import model_router

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "ALLOW_FREE_MODELS_WITH_FILES", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", return_value=_ok_response()):

        _, served = model_router.route_chat(
            task_type="vision",
            needs_tools=False,
            needs_vision=True,
            has_customer_files=True,
            requested_model="nemotron-omni-30b-free",
            messages=[],
        )

    assert served == "claude-sonnet-4.6"


def test_billing_failure_on_substituted_model_explains_the_substitution():
    """Picking a free model and being told the account is out of credits is
    incomprehensible unless the swap is spelled out."""
    import httpx

    from app.ai import model_router
    from app.ai.multi_model_client import OpenRouterError, describe_openrouter_error

    err = describe_openrouter_error(
        httpx.Response(402, json={"error": {"message": "Insufficient credits"}})
    )

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch.object(model_router, "ALLOW_FREE_MODELS_WITH_FILES", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=err):

        with pytest.raises(OpenRouterError) as caught:
            model_router.route_chat(
                task_type="vision",
                needs_tools=False,
                needs_vision=True,
                has_customer_files=True,
                requested_model="nemotron-omni-30b-free",
                messages=[],
            )

    text = str(caught.value)
    assert "claude-sonnet-4.6" in text
    assert "nemotron-omni-30b-free" in text
    assert "ALLOW_FREE_MODELS_WITH_FILES" in text


def test_billing_failure_on_chosen_model_is_not_embellished():
    """No substitution happened, so no confusing explanation is added."""
    import httpx

    from app.ai import model_router
    from app.ai.multi_model_client import OpenRouterError, describe_openrouter_error

    err = describe_openrouter_error(
        httpx.Response(402, json={"error": {"message": "Insufficient credits"}})
    )

    with patch.object(model_router, "ENABLE_FREE_MODELS", False), \
         patch("app.ai.model_router.get_default_model", return_value="claude-sonnet-4.6"), \
         patch.object(model_router, "openrouter_chat", side_effect=err):

        with pytest.raises(OpenRouterError) as caught:
            model_router.route_chat(
                task_type="code_gen",
                needs_tools=False,
                needs_vision=False,
                has_customer_files=False,
                requested_model="claude-sonnet-4.6",
                messages=[],
            )

    assert "ALLOW_FREE_MODELS_WITH_FILES" not in str(caught.value)


# ---------------------------------------------------------------------------
# Task-aware free defaults — a text-only default for an image request is what
# caused uploads to be silently rerouted onto a paid model.
# ---------------------------------------------------------------------------

class TestTaskAwareDefaults:
    def test_free_tier_text_default_is_free(self):
        from app.ai.multi_model_client import AVAILABLE_MODELS, get_default_model_for_task

        key = get_default_model_for_task(needs_vision=False, allow_paid=False)
        assert AVAILABLE_MODELS[key].cost_tier == "free"
        assert not AVAILABLE_MODELS[key].retired

    def test_subscriber_gets_a_frontier_model_not_a_free_one(self):
        """Defaulting a paying customer to a free model is a silent downgrade."""
        from app.ai.multi_model_client import AVAILABLE_MODELS, get_default_model_for_task

        for needs_vision in (False, True):
            key = get_default_model_for_task(needs_vision=needs_vision, allow_paid=True)
            cfg = AVAILABLE_MODELS[key]
            assert cfg.cost_tier != "free"
            assert not cfg.retired
            if needs_vision:
                assert cfg.supports_vision

    def test_paid_env_override_respected(self, monkeypatch):
        from app.ai import multi_model_client as mc

        monkeypatch.setenv("DEFAULT_PAID_AI_MODEL", "claude-opus-5")
        assert mc.get_paid_default_model(needs_vision=False) == "claude-opus-5"

    def test_paid_override_rejected_when_it_cannot_see(self, monkeypatch):
        from app.ai import multi_model_client as mc

        monkeypatch.setenv("DEFAULT_PAID_VISION_AI_MODEL", "deepseek-v4-pro")  # no vision
        key = mc.get_paid_default_model(needs_vision=True)
        assert mc.AVAILABLE_MODELS[key].supports_vision

    def test_free_tier_image_default_is_free_and_can_see(self):
        from app.ai.multi_model_client import AVAILABLE_MODELS, get_default_model_for_task

        key = get_default_model_for_task(needs_vision=True, allow_paid=False)
        cfg = AVAILABLE_MODELS[key]
        assert cfg.cost_tier == "free"
        assert cfg.supports_vision, "an image request must not default to a text-only model"
        assert not cfg.retired

    def test_defaults_differ_by_task(self):
        from app.ai.multi_model_client import get_default_model_for_task

        assert get_default_model_for_task(False, False) != get_default_model_for_task(True, False)

    def test_env_override_respected(self, monkeypatch):
        from app.ai import multi_model_client as mc

        monkeypatch.setenv("DEFAULT_FREE_VISION_AI_MODEL", "gemma-4-31b-free")
        assert mc.get_free_default_model(needs_vision=True) == "gemma-4-31b-free"

    def test_env_override_rejected_when_it_cannot_see(self, monkeypatch):
        """A text-only override for a vision task must not be honoured."""
        from app.ai import multi_model_client as mc

        monkeypatch.setenv("DEFAULT_FREE_VISION_AI_MODEL", "nemotron-ultra-550b-free")
        key = mc.get_free_default_model(needs_vision=True)
        assert mc.AVAILABLE_MODELS[key].supports_vision

    def test_retired_override_falls_through(self, monkeypatch):
        from app.ai import multi_model_client as mc

        monkeypatch.setenv("DEFAULT_FREE_AI_MODEL", "glm-5.2-free")  # retired
        assert not mc.AVAILABLE_MODELS[mc.get_free_default_model()].retired

    def test_registered_frontier_models_are_the_named_ones(self):
        """Fable 5.1 and GPT-6 Astra are what subscribers should land on."""
        from app.ai.multi_model_client import AVAILABLE_MODELS

        for key in ("claude-fable-5.1", "gpt-6-astra", "gpt-6-astra-pro"):
            cfg = AVAILABLE_MODELS[key]
            assert cfg.supports_vision and cfg.supports_tools and not cfg.retired

    def test_backward_compatible_signature(self):
        """Existing callers use get_free_default_model() with no argument."""
        from app.ai.multi_model_client import get_free_default_model

        assert get_free_default_model()
