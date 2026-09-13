"""
Tests for upstream OpenRouter failure handling.

Two things matter here. The message a user sees must be a sentence, not the raw
JSON envelope the provider returns. And a provider-side billing or concurrency
problem must never surface as HTTP 402, because that status drives the "you are
out of credits" modal for the *customer's* balance — telling a paying user to
buy credits they already have.

Run with:
    conda run -n forgecad python -m pytest tests/test_provider_errors.py -q
"""

import httpx
import pytest

from app.ai.multi_model_client import OpenRouterError, describe_openrouter_error
from app.api.hybrid_api import _provider_http_error

# The exact envelope OpenRouter returned when a user hit the concurrency ceiling.
IN_FLIGHT_BODY = {
    "error": {
        "message": (
            "This request would exceed your available credits given your current "
            "in-flight requests. Retry after in-flight requests settle, or add credits."
        ),
        "code": 402,
        "metadata": {
            "reason": "in_flight_budget_exhausted",
            "limit_source": "openrouter_in_flight_budget",
            "headers": {"Retry-After": "120"},
            "provider_name": None,
        },
    },
    "user_id": "user_3AIYa6fCJy5vp9xl3TecNmPZwTB",
}


def response(status: int, payload=None, headers=None, text=None) -> httpx.Response:
    if text is not None:
        return httpx.Response(status, text=text, headers=headers or {})
    return httpx.Response(status, json=payload or {}, headers=headers or {})


class TestDescribeOpenRouterError:
    def test_in_flight_budget_is_transient_with_retry_after(self):
        err = describe_openrouter_error(response(402, IN_FLIGHT_BODY))
        assert err.reason == "in_flight_budget_exhausted"
        assert err.retry_after == 120
        assert err.transient is True
        assert "120 seconds" in str(err)

    def test_in_flight_message_does_not_blame_the_user(self):
        """It is a concurrency ceiling, not the customer's empty wallet."""
        text = str(describe_openrouter_error(response(402, IN_FLIGHT_BODY))).lower()
        assert "simultaneous" in text
        assert "your credits" not in text
        assert "add credits" not in text

    def test_raw_json_never_reaches_the_message(self):
        err = describe_openrouter_error(response(402, IN_FLIGHT_BODY))
        assert "{" not in str(err) and "user_id" not in str(err)

    def test_plain_402_reads_as_a_service_issue(self):
        err = describe_openrouter_error(response(402, {"error": {"message": "no credits"}}))
        assert err.transient is False
        assert "not your account" in str(err)

    def test_rate_limit_uses_header_retry_after(self):
        err = describe_openrouter_error(
            response(429, {"error": {"message": "slow down"}}, {"Retry-After": "30"})
        )
        assert err.retry_after == 30
        assert err.transient is True

    def test_bad_credentials_names_the_env_var(self):
        err = describe_openrouter_error(response(401, {"error": {"message": "no auth"}}))
        assert "OPENROUTER_API_KEY" in str(err)
        assert err.transient is False

    def test_provider_5xx_is_transient(self):
        assert describe_openrouter_error(response(502, {})).transient is True

    def test_unknown_status_keeps_provider_message_and_model(self):
        err = describe_openrouter_error(
            response(400, {"error": {"message": "bad model id"}}), model="nemotron"
        )
        assert "bad model id" in str(err)
        assert "nemotron" in str(err)

    def test_non_json_body_does_not_raise(self):
        err = describe_openrouter_error(response(500, text="<html>gateway error</html>"))
        assert isinstance(err, OpenRouterError)
        assert str(err)

    def test_subclasses_value_error_so_existing_handlers_still_catch_it(self):
        """Call sites already guard model calls with `except ValueError`."""
        assert isinstance(describe_openrouter_error(response(402, IN_FLIGHT_BODY)), ValueError)


class TestProviderHttpMapping:
    @pytest.mark.parametrize(
        "status,payload",
        [
            (402, IN_FLIGHT_BODY),
            (402, {"error": {"message": "no credits"}}),
            (401, {"error": {"message": "no auth"}}),
            (429, {"error": {"message": "slow"}}),
            (503, {}),
            (400, {"error": {"message": "bad model"}}),
        ],
    )
    def test_never_returns_402(self, status, payload):
        """402 is reserved for the user's own credit balance."""
        http = _provider_http_error(describe_openrouter_error(response(status, payload)))
        assert http.status_code != 402

    def test_transient_becomes_503_with_retry_after_header(self):
        http = _provider_http_error(describe_openrouter_error(response(402, IN_FLIGHT_BODY)))
        assert http.status_code == 503
        assert http.headers["Retry-After"] == "120"

    def test_operator_misconfiguration_becomes_503(self):
        http = _provider_http_error(
            describe_openrouter_error(response(401, {"error": {"message": "no auth"}}))
        )
        assert http.status_code == 503

    def test_other_provider_errors_become_502(self):
        http = _provider_http_error(
            describe_openrouter_error(response(400, {"error": {"message": "bad model"}}))
        )
        assert http.status_code == 502

    def test_no_retry_after_header_when_none_given(self):
        http = _provider_http_error(describe_openrouter_error(response(503, {})))
        assert "retry-after" not in {k.lower() for k in (http.headers or {})}


class TestErrorPropagation:
    def test_agent_reraises_provider_errors_instead_of_flattening(self):
        """The old behaviour wrapped these into 'Code generation failed: <json>'."""
        from unittest.mock import patch

        from app.ai.tool_based_agent import process_with_tools

        err = describe_openrouter_error(response(402, IN_FLIGHT_BODY))
        with patch("app.ai.model_router.openrouter_chat", side_effect=err):
            with pytest.raises(OpenRouterError) as caught:
                process_with_tools(user_message="make a cube", model="claude-sonnet-4.6")
        assert caught.value.reason == "in_flight_budget_exhausted"
