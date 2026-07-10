"""tests/test_concurrency_sanity.py — P8.1 concurrency sanity test.

Proves that parallel drawing-generation requests (CPU-heavy HLR offloaded via
anyio.CapacityLimiter(2)) do NOT stall other endpoints sharing the same event
loop.

Marker: @pytest.mark.slow  (typical runtime 30-90 s on CI/local; depends on
number of OCC-capable CPUs).

Run standalone:
    conda run -n forgecad python -m pytest tests/test_concurrency_sanity.py -v -p no:warnings
Full suite:
    conda run -n forgecad python -m pytest tests/ -q -p no:warnings
"""
from __future__ import annotations

import os
import sys
import threading
import time
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock

import anyio
import httpx
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))


# ---------------------------------------------------------------------------
# Geometry helpers — identical to test_drawings_api.py
# ---------------------------------------------------------------------------

def _make_simple_box_shape():
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox

    return BRepPrimAPI_MakeBox(30.0, 20.0, 10.0).Shape()


def _write_step(shape, path: str) -> None:
    from OCC.Core.IFSelect import IFSelect_RetDone
    from OCC.Core.STEPControl import STEPControl_AsIs, STEPControl_Writer

    writer = STEPControl_Writer()
    writer.Transfer(shape, STEPControl_AsIs)
    status = writer.Write(path)
    assert status == IFSelect_RetDone, f"STEP write failed: {status}"


@pytest.fixture(scope="module")
def box_step_path(tmp_path_factory):
    """Small 30×20×10 box as a STEP file (module-scoped; generated once)."""
    p = tmp_path_factory.mktemp("conc_step") / "box.step"
    _write_step(_make_simple_box_shape(), str(p))
    return str(p)


# ---------------------------------------------------------------------------
# Dependency stubs — same pattern as test_drawings_api.py
# ---------------------------------------------------------------------------

def _make_stub_user():
    return SimpleNamespace(
        id=uuid.uuid4(),
        subscription_tier="free",
        is_admin=False,
        is_active=True,
        is_verified=True,
    )


def _make_mock_db():
    session = MagicMock()
    session.add = MagicMock()
    session.commit = MagicMock()
    session.rollback = MagicMock()
    return session


# ---------------------------------------------------------------------------
# Rate-limiter reset — same autouse pattern as test_drawings_api.py.
# This test intentionally fires >10 request-equivalent load; we reset the
# in-process counter before the test instead of weakening prod rate limits.
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """Clear in-process rate-limit counters before every test in this module."""
    from app.middleware.rate_limit import limiter

    limiter.reset()
    yield


# ---------------------------------------------------------------------------
# Pin anyio backend to asyncio (trio is not installed in the forgecad env).
# ---------------------------------------------------------------------------

@pytest.fixture
def anyio_backend():
    return "asyncio"


# ---------------------------------------------------------------------------
# P8.1 — main concurrency sanity assertion
# ---------------------------------------------------------------------------

@pytest.mark.anyio
@pytest.mark.slow  # NOTE: typical wall-time 30-90 s (5 real OCC drawing ops)
async def test_concurrent_drawings_dont_stall_light_endpoints(
    box_step_path: str,
    monkeypatch,
) -> None:
    """
    Fires 5 concurrent POST /api/drawings/generate requests while issuing
    20 sequential GET /api/hybrid/export-capabilities probes to verify the
    event loop stays responsive under CPU-heavy HLR load.

    Three assertions:
    1. All 5 drawing requests return HTTP 200 with a valid SVG payload.
    2. The p95 response-time of the light GET probes stays under 500 ms
       (generous CI margin; typical observed value is < 50 ms since HLR
       executes in the dedicated CapacityLimiter threadpool, not the event
       loop).
    3. Peak number of simultaneously executing generate_drawing calls is
       observed to be ≤ 2, confirming the CapacityLimiter(2) cap is in effect.
    """
    from app.main import app
    from app.core.security import get_current_user
    from app.core.database import get_db
    from app.api.drawings import _require_geofenced_user
    import app.core.drawing.engine as engine_mod

    stub_user = _make_stub_user()

    app.dependency_overrides[get_current_user] = lambda: stub_user
    app.dependency_overrides[get_db] = _make_mock_db
    # Short-circuit the geofence dependency (covered separately by unit tests).
    app.dependency_overrides[_require_geofenced_user] = lambda: stub_user

    # ------------------------------------------------------------------
    # Monkeypatch generate_drawing with a thread-safe concurrency tracker.
    # The endpoint does a deferred `from app.core.drawing.engine import
    # generate_drawing` on every call, so patching the module attribute is
    # sufficient — Python re-reads the attribute from the cached module object
    # each time the import statement executes.
    # ------------------------------------------------------------------
    _real_generate = engine_mod.generate_drawing
    _lock = threading.Lock()
    _concurrent = [0]   # current in-flight count
    _peak_seen = [0]    # maximum simultaneous in-flight count observed

    def _tracked_generate(req):
        with _lock:
            _concurrent[0] += 1
            if _concurrent[0] > _peak_seen[0]:
                _peak_seen[0] = _concurrent[0]
        try:
            return _real_generate(req)
        finally:
            with _lock:
                _concurrent[0] -= 1

    monkeypatch.setattr(engine_mod, "generate_drawing", _tracked_generate)

    try:
        # Read STEP bytes once; bytes objects are immutable — safe to share
        # across concurrent async tasks without copying.
        with open(box_step_path, "rb") as fh:
            step_bytes = fh.read()

        drawing_responses: list[httpx.Response] = []
        light_timings: list[float] = []

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:

            async def _drawing_task() -> None:
                """POST one 4-view SVG drawing request."""
                resp = await client.post(
                    "/api/drawings/generate",
                    data={
                        "views": "front,top,right,iso",
                        "sheet": "A4",
                        "format": "svg",
                    },
                    files={
                        "file": ("box.step", step_bytes, "application/octet-stream")
                    },
                    timeout=120.0,
                )
                drawing_responses.append(resp)

            async def _lights_task() -> None:
                """Fire 20 sequential light GETs while drawings are in-flight."""
                # Small delay so drawing tasks enter the threadpool first.
                await anyio.sleep(0.2)
                for _ in range(20):
                    t0 = time.perf_counter()
                    await client.get(
                        "/api/hybrid/export-capabilities", timeout=10.0
                    )
                    light_timings.append(time.perf_counter() - t0)

            # Both task groups run concurrently; the task group exits only
            # after ALL tasks (all 5 drawings + the lights pass) complete.
            async with anyio.create_task_group() as tg:
                for _ in range(5):
                    tg.start_soon(_drawing_task)
                tg.start_soon(_lights_task)

        # ------------------------------------------------------------------
        # Assertion 1 — all 5 drawings returned 200 with valid SVG payload
        # ------------------------------------------------------------------
        assert len(drawing_responses) == 5, (
            f"Expected 5 drawing responses, got {len(drawing_responses)}"
        )
        for idx, resp in enumerate(drawing_responses):
            assert resp.status_code == 200, (
                f"Drawing[{idx}] HTTP {resp.status_code}: {resp.text[:300]}"
            )
            body = resp.json()
            assert body.get("success") is True, (
                f"Drawing[{idx}] success!=True: {body}"
            )
            drawing = body.get("drawing", {})
            assert "svg" in drawing, f"Drawing[{idx}] missing 'svg' key"
            assert "<svg" in drawing["svg"], (
                f"Drawing[{idx}] svg field does not contain SVG markup"
            )

        # ------------------------------------------------------------------
        # Assertion 2 — p95 of light GETs < 500 ms
        # ------------------------------------------------------------------
        assert len(light_timings) == 20, (
            f"Expected 20 light-GET timings, got {len(light_timings)}"
        )
        sorted_t = sorted(light_timings)
        # With 20 samples, index 18 is the 95th percentile (0-based: 19th value).
        p95 = sorted_t[int(len(sorted_t) * 0.95) - 1]
        p50 = sorted_t[len(sorted_t) // 2]

        print(
            f"\n[P8.1] light-GET p50={p50 * 1000:.1f} ms  "
            f"p95={p95 * 1000:.1f} ms  "
            f"peak_hlr_concurrency={_peak_seen[0]}"
        )

        assert p95 < 0.500, (
            f"p95 of light GET under concurrent HLR load = {p95 * 1000:.1f} ms "
            f"(threshold 500 ms). The event loop appears to be blocked by "
            f"drawing generation — check CapacityLimiter threadpool offload."
        )

        # ------------------------------------------------------------------
        # Assertion 3 — CapacityLimiter cap observed: peak HLR ≤ 2
        # ------------------------------------------------------------------
        assert _peak_seen[0] >= 1, (
            "generate_drawing was never invoked — monkeypatch did not take "
            "effect. Check the deferred import path in app/api/drawings.py."
        )
        assert _peak_seen[0] <= 2, (
            f"Peak simultaneous generate_drawing executions = {_peak_seen[0]} "
            f"(CapacityLimiter(2) should cap this at ≤ 2). The limiter may "
            f"not be wired correctly."
        )

    finally:
        # Always restore dependency overrides so other tests are not polluted.
        app.dependency_overrides.clear()
