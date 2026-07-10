"""engine.py — P1.8 top-level drawing engine orchestrator.

Public API
----------
DrawingRequest      – input dataclass (source_path, format, budget, …)
DrawingResult       – output dataclass (svg, dxf_bytes, scale_label, warnings, …)
DrawingTimeoutError – raised when total or per-view time budget is exceeded
DrawingGeometryError – raised when the source file cannot be loaded or is degenerate
generate_drawing    – main entry point; safe to call from a thread-pool executor

Budget enforcement strategy
---------------------------
HLR (hidden-line removal) is a blocking C++ call that cannot be interrupted.
Two complementary mechanisms are therefore used:

1. _TimeBudget.check(stage) — called *between* every major pipeline stage.
   If the clock has passed the deadline, DrawingTimeoutError is raised before
   starting the next stage.

2. Per-view projection in a worker thread:
       future = executor.submit(project_view, …)
       vp = future.result(timeout=per_view_budget_s)
   On TimeoutError the per-view limit is exceeded.  The orphaned thread
   continues running in the background until OCC finishes — this is
   intentional and acceptable.  Callers that catch DrawingTimeoutError can
   return HTTP 504 immediately; the thread is bounded by the HLR computation
   and will exit on its own.
"""

from __future__ import annotations

import concurrent.futures
import os
import time
from dataclasses import dataclass, field
from typing import Optional

from app.core.drawing.types import (
    PartProjection,
    SheetSize,
    ViewName,
    ViewProjection,
)
from app.core.drawing.projector import (
    load_shape_from_step,
    load_solid_from_stl,
    project_view,
)
from app.core.drawing.layout import LayoutOptions, compute_layout
from app.core.drawing.renderer_svg import render_svg
from app.core.drawing.renderer_dxf import render_dxf_bytes

__all__ = [
    "DrawingRequest",
    "DrawingResult",
    "DrawingTimeoutError",
    "DrawingGeometryError",
    "generate_drawing",
]

_DEFAULT_VIEWS: list[ViewName] = [
    ViewName.FRONT,
    ViewName.TOP,
    ViewName.RIGHT,
    ViewName.ISO,
]

# Mirrors the constant in projector.py — used to emit a decimation warning.
_STL_DECIMATE_LIMIT = 50_000


# ---------------------------------------------------------------------------
# Exceptions
# ---------------------------------------------------------------------------

class DrawingTimeoutError(RuntimeError):
    """Raised when a time budget (total or per-view) is exceeded."""


class DrawingGeometryError(ValueError):
    """Raised when the source file cannot be loaded or produces degenerate geometry."""


# ---------------------------------------------------------------------------
# _TimeBudget — inter-stage elapsed-time checker
# ---------------------------------------------------------------------------

class _TimeBudget:
    """Track a wall-clock deadline and check it between pipeline stages.

    HLR is a blocking C++ call that cannot be interrupted, so we check the
    budget *between* stages rather than trying to cancel mid-computation.
    """

    # Budgets below this threshold are force-expired at construction time.
    # No drawing pipeline stage (STEP load, HLR, layout, render) can complete
    # in under 1 ms, so values below this are semantically "zero budget".
    _MIN_MEANINGFUL_S: float = 1e-3  # 1 ms

    def __init__(self, total_s: float) -> None:
        if total_s < self._MIN_MEANINGFUL_S:
            # Force the deadline into the past so that check("init") fires
            # immediately before any I/O or geometry work begins.
            self._deadline = time.monotonic() - 1.0
        else:
            self._deadline = time.monotonic() + total_s

    @property
    def remaining_s(self) -> float:
        return self._deadline - time.monotonic()

    def check(self, stage: str) -> None:
        """Raise DrawingTimeoutError if the total budget has been exhausted."""
        if time.monotonic() >= self._deadline:
            raise DrawingTimeoutError(
                f"Drawing generation exceeded total time budget at stage '{stage}'"
            )


# ---------------------------------------------------------------------------
# Extension-inference helper
# ---------------------------------------------------------------------------

def _infer_source_kind(path: str) -> str:
    """Return 'step' or 'stl' inferred from the file extension.

    Unknown extensions default to 'step' (STEP loaders are more forgiving
    and will produce a clear error for truly invalid files).
    """
    ext = os.path.splitext(path)[1].lower()
    if ext in (".step", ".stp"):
        return "step"
    if ext == ".stl":
        return "stl"
    return "step"


# ---------------------------------------------------------------------------
# DrawingRequest / DrawingResult dataclasses
# ---------------------------------------------------------------------------

@dataclass
class DrawingRequest:
    """Input specification for :func:`generate_drawing`.

    Fields
    ------
    source_path
        Absolute or relative path to the STEP or STL file.
    source_kind
        'step' | 'stl'.  Left blank → inferred from the file extension.
    views
        Which standard views to project.  Default: all four (FRONT, TOP,
        RIGHT, ISO).
    sheet
        Paper size for the sheet layout.
    format
        Output format: 'svg' | 'dxf' | 'both'.
    include_hidden
        If False, hidden polylines and hidden circles are stripped before
        layout so the hidden SVG/DXF layer is empty.
    include_dimensions
        If False, no auto-dimensions are added (passes through to layout.py).
    part_name
        Part name for the title block.
    drawing_no
        Optional drawing reference number for the title block.
    total_budget_s
        Wall-clock seconds for the whole pipeline.  Default 60 s.
    per_view_budget_s
        Per-view projection timeout.  Default 20 s.
    """
    source_path: str
    source_kind: str = ""          # auto-inferred if blank
    views: list[ViewName] = field(
        default_factory=lambda: list(_DEFAULT_VIEWS)
    )
    sheet: SheetSize = SheetSize.A4
    format: str = "svg"            # 'svg' | 'dxf' | 'both'
    include_hidden: bool = True
    include_dimensions: bool = True
    part_name: str = "Part"
    drawing_no: str = ""
    total_budget_s: float = 60.0
    per_view_budget_s: float = 20.0

    def __post_init__(self) -> None:
        if not self.source_kind:
            self.source_kind = _infer_source_kind(self.source_path)


@dataclass
class DrawingResult:
    """Output of :func:`generate_drawing`.

    Fields
    ------
    svg
        SVG document string, or None when format='dxf'.
    dxf_bytes
        DXF file bytes, or None when format='svg'.
    scale_label
        ISO 5455 scale string, e.g. '1:1', '1:5', '2:1'.
    sheet
        Sheet size used.
    views
        View names actually rendered, e.g. ['front', 'top', 'right', 'iso'].
    source_kind
        'brep' (STEP) | 'mesh' (STL).
    warnings
        Advisory strings for the caller, e.g. mesh-source note, decimation.
    """
    svg: Optional[str]
    dxf_bytes: Optional[bytes]
    scale_label: str
    sheet: SheetSize
    views: list[str]
    source_kind: str
    warnings: list[str]


# ---------------------------------------------------------------------------
# Hidden-line strip helper
# ---------------------------------------------------------------------------

def _strip_hidden(vp: ViewProjection) -> ViewProjection:
    """Return a copy of *vp* with hidden polylines and hidden circles removed.

    Visible circles are preserved so the dimensioner can still produce Ø / R
    callouts.  The dimensioner deduplicates circles by (cx, cy, radius) —
    removing hidden-only circles therefore does not affect visible-circle
    annotations (which appear in both the visible and hidden circle lists for
    through-holes, for example).
    """
    return ViewProjection(
        view=vp.view,
        visible=vp.visible,
        hidden=[],
        circles=[c for c in vp.circles if not c.hidden],
        bbox=vp.bbox,           # bbox intentionally preserved (space still reserved)
        source_kind=vp.source_kind,
    )


# ---------------------------------------------------------------------------
# Main orchestrator
# ---------------------------------------------------------------------------

def generate_drawing(req: DrawingRequest) -> DrawingResult:
    """Load a STEP or STL file and produce a 2D engineering drawing.

    Pipeline
    --------
    1.  Budget init check (fires immediately if budget already expired).
    2.  Emit mesh/decimation warnings for STL input.
    3.  Load geometry via projector.load_shape_from_step / load_solid_from_stl.
    4.  Project each view in a worker thread (future.result(timeout=per_view_budget_s)).
    5.  Optionally strip hidden lines/circles.
    6.  Compute PartProjection 3-D bbox.
    7.  compute_layout → SheetLayout.
    8.  render_svg / render_dxf_bytes.
    9.  Return DrawingResult.

    Time-budget checks are inserted between every stage.  See module docstring
    for the rationale behind the two-tier budget strategy.

    Raises
    ------
    DrawingTimeoutError
        When the total budget or a per-view budget is exceeded.
    DrawingGeometryError
        When the source file is missing, unreadable, or produces a null shape.
    """
    warnings_out: list[str] = []
    budget = _TimeBudget(req.total_budget_s)

    # ------------------------------------------------------------------
    # 1. Budget check before any work
    # ------------------------------------------------------------------
    budget.check("init")

    # ------------------------------------------------------------------
    # 2. Source-kind and mesh warnings
    # ------------------------------------------------------------------
    source_kind = req.source_kind   # 'step' | 'stl'
    occ_kind = "brep" if source_kind == "step" else "mesh"

    if occ_kind == "mesh":
        warnings_out.append(
            "mesh-sourced: curved surfaces may appear faceted; "
            "diameter callouts derived from polyline fitting (reduced precision)"
        )
        # Peek at triangle count before loading to emit a decimation warning if
        # the STL exceeds the projector's decimation threshold.  trimesh is
        # already a dependency of projector.py so this does not add overhead.
        try:
            import trimesh as _trimesh
            _mesh_peek = _trimesh.load(req.source_path, force="mesh", process=False)
            if len(_mesh_peek.faces) > _STL_DECIMATE_LIMIT:
                warnings_out.append(
                    f"decimation applied: STL had {len(_mesh_peek.faces)} triangles, "
                    f"simplified to {_STL_DECIMATE_LIMIT}"
                )
            del _mesh_peek
        except Exception:
            pass  # trimesh unavailable or unreadable — skip decimation warning

    budget.check("pre-load")

    # ------------------------------------------------------------------
    # 3. Load geometry
    # ------------------------------------------------------------------
    try:
        if source_kind == "step":
            shape = load_shape_from_step(req.source_path)
        else:
            shape = load_solid_from_stl(req.source_path)
        # Guard against a null shape (e.g. valid-but-empty file)
        if shape.IsNull():
            raise DrawingGeometryError(
                f"Source file produced an empty/null shape: '{req.source_path}'"
            )
    except DrawingGeometryError:
        raise
    except FileNotFoundError as exc:
        raise DrawingGeometryError(
            f"Source file not found: '{req.source_path}'"
        ) from exc
    except Exception as exc:
        raise DrawingGeometryError(
            f"Failed to load {source_kind.upper()} geometry from "
            f"'{req.source_path}': {exc}"
        ) from exc

    budget.check("post-load")

    # ------------------------------------------------------------------
    # 4. Project each view in a worker thread with per-view timeout
    #
    # We manage the executor manually (no `with` block) so that on timeout
    # we can call shutdown(wait=False) and return immediately — the orphaned
    # thread runs to completion in the background.
    # ------------------------------------------------------------------
    projected: list[ViewProjection] = []
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    _timed_out = False

    try:
        for view in req.views:
            budget.check(f"pre-project-{view.value}")
            future = executor.submit(project_view, shape, view, occ_kind)
            try:
                vp = future.result(timeout=req.per_view_budget_s)
            except concurrent.futures.TimeoutError:
                _timed_out = True
                # The orphaned thread continues executing in the background
                # until the HLR C++ kernel finishes.  This is acceptable:
                # the caller returns 504, and the thread dies on its own.
                raise DrawingTimeoutError(
                    f"View projection '{view.value}' exceeded per-view budget "
                    f"({req.per_view_budget_s:.1f}s)"
                )
            projected.append(vp)
    finally:
        # On timeout: don't block waiting for the orphaned thread.
        # On normal exit: wait for the executor to clean up properly.
        executor.shutdown(wait=not _timed_out)

    budget.check("post-project")

    # ------------------------------------------------------------------
    # 5. Strip hidden lines / circles if not requested
    # ------------------------------------------------------------------
    if not req.include_hidden:
        projected = [_strip_hidden(vp) for vp in projected]

    # ------------------------------------------------------------------
    # 6. Build PartProjection (need 3-D bounding box)
    # ------------------------------------------------------------------
    from OCC.Core.Bnd import Bnd_Box
    from OCC.Core.BRepBndLib import brepbndlib

    b = Bnd_Box()
    brepbndlib.Add(shape, b)
    bbox3d = b.Get()   # (xmin, ymin, zmin, xmax, ymax, zmax)

    part = PartProjection(
        views=projected,
        bbox3d=bbox3d,
        source_kind=occ_kind,
    )

    budget.check("pre-layout")

    # ------------------------------------------------------------------
    # 7. Sheet layout (scale selection + dimensioning)
    # ------------------------------------------------------------------
    layout_opts = LayoutOptions(
        sheet=req.sheet,
        views=req.views,
        include_hidden=req.include_hidden,
        include_dimensions=req.include_dimensions,
        part_name=req.part_name,
        drawing_no=req.drawing_no,
    )

    try:
        layout = compute_layout(part, layout_opts)
    except Exception as exc:
        raise DrawingGeometryError(
            f"Sheet layout failed (geometry may be degenerate or too large "
            f"for the chosen sheet): {exc}"
        ) from exc

    budget.check("post-layout")

    # ------------------------------------------------------------------
    # 8. Render
    # ------------------------------------------------------------------
    svg_out: Optional[str] = None
    dxf_out: Optional[bytes] = None

    fmt = req.format.lower()
    if fmt in ("svg", "both"):
        svg_out = render_svg(layout)

    budget.check("post-svg")

    if fmt in ("dxf", "both"):
        dxf_out = render_dxf_bytes(layout)

    budget.check("post-dxf")

    # ------------------------------------------------------------------
    # 9. Assemble and return result
    # ------------------------------------------------------------------
    return DrawingResult(
        svg=svg_out,
        dxf_bytes=dxf_out,
        scale_label=layout.scale_label,
        sheet=layout.sheet,
        views=[v.value for v in req.views],
        source_kind=occ_kind,
        warnings=warnings_out,
    )
