"""tests/test_model_stats.py — TRACK.1 model quality tracking.

Covers the pure scoring/badge logic, the served-model estimate that mirrors
the router's passthrough guards, and the /api/hybrid/models enrichment
(capabilities + best_for) plus the accept endpoint.

Run:
    conda run -n forgecad python -m pytest tests/test_model_stats.py -v
"""
from __future__ import annotations

import os
import sys
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest
from fastapi.testclient import TestClient

from app.services.model_stats_service import (
    _MIN_SAMPLES,
    _score,
    compute_best_for,
    served_model_estimate,
)


# ── Pure logic ────────────────────────────────────────────────────────────────


class TestScore:
    def test_acceptance_dominates(self):
        high_accept = _score(10, 10, 8, 0)
        low_accept = _score(10, 10, 2, 0)
        assert high_accept > low_accept

    def test_refines_penalize(self):
        assert _score(10, 10, 5, 0) > _score(10, 10, 5, 8)

    def test_zero_generations_is_zero(self):
        assert _score(0, 0, 0, 0) == 0.0


class TestComputeBestFor:
    def _row(self, model, task, n=20, score=0.5):
        return {
            "model": model, "task_type": task, "n_generations": n,
            "success_rate": 1.0, "acceptance_rate": 0.5, "refine_rate": 0.1,
            "score": score,
        }

    def test_picks_top_scored_per_task(self):
        # insights arrive sorted by score desc per task (service guarantees it)
        insights = [
            self._row("a", "text_to_3d", score=0.9),
            self._row("b", "text_to_3d", score=0.5),
            self._row("c", "image_to_3d", score=0.8),
        ]
        assert compute_best_for(insights) == {"text_to_3d": "a", "image_to_3d": "c"}

    def test_min_sample_threshold(self):
        insights = [self._row("a", "text_to_3d", n=_MIN_SAMPLES - 1, score=0.9)]
        assert compute_best_for(insights) == {}

    def test_unknown_task_ignored(self):
        insights = [self._row("a", "weird_task", score=0.9)]
        assert compute_best_for(insights) == {}


class TestServedModelEstimate:
    def test_text_only_model_with_image_reroutes_to_default(self):
        assert served_model_estimate("nemotron-super-120b-free", has_image=True) \
            == "claude-sonnet-4.6"

    def test_free_vision_model_with_image_reroutes_privacy(self):
        assert served_model_estimate("nemotron-nano-vl-free", has_image=True) \
            == "claude-sonnet-4.6"

    def test_paid_vision_model_with_image_unchanged(self):
        assert served_model_estimate("claude-sonnet-4.6", has_image=True) \
            == "claude-sonnet-4.6"

    def test_text_only_request_unchanged(self):
        assert served_model_estimate("nemotron-super-120b-free", has_image=False) \
            == "nemotron-super-120b-free"

    def test_unknown_and_none(self):
        assert served_model_estimate("future-model", has_image=True) == "future-model"
        assert served_model_estimate(None, has_image=True) is None


# ── API surface ───────────────────────────────────────────────────────────────


def _make_stub_user():
    return SimpleNamespace(
        id=uuid.uuid4(),
        subscription_tier="free",
        is_admin=False,
        is_active=True,
        is_verified=True,
    )


@pytest.fixture(scope="module")
def stub_user():
    return _make_stub_user()


@pytest.fixture(scope="module")
def client(stub_user):
    from app.main import app
    from app.core.security import get_current_user
    from app.core.database import get_db

    app.dependency_overrides[get_current_user] = lambda: stub_user
    app.dependency_overrides[get_db] = lambda: MagicMock()

    with TestClient(app, raise_server_exceptions=False) as c:
        yield c

    app.dependency_overrides.clear()


class TestModelsEndpointEnrichment:
    def test_capabilities_and_best_for(self, client):
        with patch(
            "app.services.model_stats_service.best_for",
            return_value={"image_to_3d": "claude-sonnet-4.6"},
        ):
            resp = client.get("/api/hybrid/models")
        assert resp.status_code == 200
        models = {m["id"]: m for m in resp.json()["models"]}

        sonnet = models["claude-sonnet-4.6"]
        assert sonnet["capabilities"] == ["text_to_3d", "image_to_3d"]
        assert sonnet["best_for"] == ["image_to_3d"]

        nemotron = models["nemotron-super-120b-free"]
        assert nemotron["capabilities"] == ["text_to_3d"]
        assert nemotron["best_for"] == []

    def test_new_vision_models_registered(self, client):
        with patch("app.services.model_stats_service.best_for", return_value={}):
            resp = client.get("/api/hybrid/models")
        models = {m["id"]: m for m in resp.json()["models"]}
        for key in ("grok-4.5", "glm-4.6v", "kimi-k2.6"):
            assert key in models, f"{key} missing from /models"
            assert models[key]["supports_vision"] is True


class TestAcceptEndpoint:
    def test_accept_logs_event(self, client, stub_user):
        session = {"user_id": str(stub_user.id), "scad_code": "cube(1);"}
        store = MagicMock()
        store.get_session.return_value = session

        with patch("app.api.hybrid_api.get_session_store", return_value=store), \
             patch("app.services.model_stats_service.log_event") as mock_log:
            resp = client.post(
                "/api/hybrid/sessions/some-session/accept",
                json={"model": "gpt-5.5"},
            )
        assert resp.status_code == 200
        assert resp.json() == {"success": True}
        mock_log.assert_called_once()
        kwargs = mock_log.call_args.kwargs
        assert mock_log.call_args.args == ("accept",)
        assert kwargs["session_id"] == "some-session"
        assert kwargs["model_requested"] == "gpt-5.5"

    def test_accept_unknown_session_404(self, client):
        store = MagicMock()
        store.get_session.return_value = None
        with patch("app.api.hybrid_api.get_session_store", return_value=store):
            resp = client.post(
                "/api/hybrid/sessions/nope/accept", json={"model": "gpt-5.5"}
            )
        assert resp.status_code == 404
