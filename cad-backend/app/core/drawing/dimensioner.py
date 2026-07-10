"""dimensioner.py — P1.4 + P1.5 auto-dimensioner for the 2D drawing engine.

Pure-Python geometry, ISO 129-ish conventions.
No OCC imports: works against synthetic ViewProjection fixtures in tests and
against projector.py output in production.

Public API
----------
DimensionOptions  – configuration dataclass (kept here, not in types.py)
dimension_part    – dimensions all views of a PartProjection (cross-view dedup)
dimension_view    – dimensions one ViewProjection (used directly by tests)
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.core.drawing.types import (
    CircleRecord,
    DimensionedView,
    DimensionEntity,
    PartProjection,
    TextLabel,
    ViewName,
    ViewProjection,
)

__all__ = [
    "DimensionOptions",
    "dimension_part",
    "dimension_view",
]


# ---------------------------------------------------------------------------
# Options
# ---------------------------------------------------------------------------

@dataclass
class DimensionOptions:
    """Configuration passed to dimension_part / dimension_view."""
    include_overall: bool = True
    include_circles: bool = True
    max_circle_callouts: int = 12
    text_height: float = 3.5


# ---------------------------------------------------------------------------
# ISO 129-ish layout constants (mm)
# ---------------------------------------------------------------------------

_EXT_GAP: float = 1.0          # gap from geometry edge → extension line start
_EXT_OVERSHOOT: float = 2.0    # extension line goes this far past the dim line
_DIM_OFFSET_FIRST: float = 8.0 # first dim line: 8 mm outside the bbox edge
_DIM_OFFSET_STEP: float = 7.0  # stacking increment for parallel dims on same side
_ARROW_LENGTH: float = 3.0     # mm
_ARROW_HALF_WIDTH: float = 1.0 # mm
# Legacy leader constants (kept for backward compatibility; no longer used by callout code)
_LEADER_LANDING: float = 5.0   # horizontal landing line length for circle leaders
_CIRCLE_BBOX_MARGIN: float = 10.0  # minimum clearance outside bbox for leader landing
_MIN_CIRCLE_RADIUS: float = 0.5    # circles smaller than this are skipped
_CENTERLINE_OVERSHOOT: float = 3.0 # ISO 128: centerlines extend this far past circle edge

# Ladder callout constants (FIX 3)
_LADDER_X_GAP: float = 6.0      # x from bbox xmax to label start
_LADDER_PITCH: float = 6.0      # vertical pitch between ladder rungs (mm)
_LADDER_ELBOW_X: float = 2.0    # x from bbox xmax to elbow corner
_CHAR_WIDTH: float = 2.2         # mm per character at 3.5 mm text height


# ---------------------------------------------------------------------------
# Value formatting
# ---------------------------------------------------------------------------

def _fmt(val: float) -> str:
    """Format a float trimming trailing zeros ('100.0' → '100', '12.5' → '12.5')."""
    return f"{val:g}"


# ---------------------------------------------------------------------------
# Linear dimension builders  (these are module-level so tests can import them)
# ---------------------------------------------------------------------------

def _make_linear_h(
    xmin: float,
    xmax: float,
    ref_ymin: float,
    offset: float,
    text_height: float,
    value_scale: float = 1.0,
) -> DimensionEntity:
    """Horizontal overall dimension placed *below* the view.

    Dimension line at y = ref_ymin - offset.
    Extension lines run from (ref_ymin - _EXT_GAP) down to
    (dim_y - _EXT_OVERSHOOT), one at xmin and one at xmax.
    Filled triangular arrowheads at both ends of the dimension line.
    Text label centred above the dimension line (text_y = dim_y + 1 mm).

    value_scale: multiply the measured length to get the model-true value for
        the label and value_mm field.  Default 1.0 (geometry already in model
        space).  Pass 1/scale when geometry has been scaled to sheet mm so that
        labels still read true model dimensions.
    """
    value = (xmax - xmin) * value_scale   # model-true length
    dim_y = ref_ymin - offset

    ext_start_y = ref_ymin - _EXT_GAP    # gap from geometry
    ext_end_y = dim_y - _EXT_OVERSHOOT   # overshoot past dim line

    lines: list[tuple] = [
        ((xmin, ext_start_y), (xmin, ext_end_y)),   # left extension line
        ((xmax, ext_start_y), (xmax, ext_end_y)),   # right extension line
        ((xmin, dim_y), (xmax, dim_y)),              # dimension line
    ]

    # Left arrowhead: tip at (xmin, dim_y), body extends rightward (inward)
    left_arrow = [
        (xmin, dim_y),
        (xmin + _ARROW_LENGTH, dim_y + _ARROW_HALF_WIDTH),
        (xmin + _ARROW_LENGTH, dim_y - _ARROW_HALF_WIDTH),
        (xmin, dim_y),  # close polygon
    ]
    # Right arrowhead: tip at (xmax, dim_y), body extends leftward (inward)
    right_arrow = [
        (xmax, dim_y),
        (xmax - _ARROW_LENGTH, dim_y + _ARROW_HALF_WIDTH),
        (xmax - _ARROW_LENGTH, dim_y - _ARROW_HALF_WIDTH),
        (xmax, dim_y),  # close polygon
    ]

    # Text centred horizontally, 1 mm above the dimension line
    label = TextLabel(
        position=((xmin + xmax) / 2, dim_y + 1.0),
        text=_fmt(value),
        height_mm=text_height,
        rotation_deg=0.0,
        anchor="middle",
    )

    return DimensionEntity(
        kind="linear-h",
        value_mm=value,
        lines=lines,
        arrows=[left_arrow, right_arrow],
        label=label,
    )


def _make_linear_v(
    ymin: float,
    ymax: float,
    ref_xmin: float,
    offset: float,
    text_height: float,
    value_scale: float = 1.0,
) -> DimensionEntity:
    """Vertical overall dimension placed *left* of the view.

    Dimension line at x = ref_xmin - offset.
    Extension lines run from (ref_xmin - _EXT_GAP) leftward to
    (dim_x - _EXT_OVERSHOOT), one at ymin and one at ymax.
    Filled triangular arrowheads at both ends of the dimension line.
    Text label rotated 90°, 1.5 mm left of the dimension line.

    value_scale: see _make_linear_h for semantics.
    """
    value = (ymax - ymin) * value_scale   # model-true length
    dim_x = ref_xmin - offset

    ext_start_x = ref_xmin - _EXT_GAP    # gap from geometry
    ext_end_x = dim_x - _EXT_OVERSHOOT   # overshoot past dim line

    lines: list[tuple] = [
        ((ext_start_x, ymin), (ext_end_x, ymin)),   # bottom extension line
        ((ext_start_x, ymax), (ext_end_x, ymax)),   # top extension line
        ((dim_x, ymin), (dim_x, ymax)),              # dimension line
    ]

    # Bottom arrowhead: tip at (dim_x, ymin), body extends upward (inward)
    bottom_arrow = [
        (dim_x, ymin),
        (dim_x + _ARROW_HALF_WIDTH, ymin + _ARROW_LENGTH),
        (dim_x - _ARROW_HALF_WIDTH, ymin + _ARROW_LENGTH),
        (dim_x, ymin),  # close polygon
    ]
    # Top arrowhead: tip at (dim_x, ymax), body extends downward (inward)
    top_arrow = [
        (dim_x, ymax),
        (dim_x + _ARROW_HALF_WIDTH, ymax - _ARROW_LENGTH),
        (dim_x - _ARROW_HALF_WIDTH, ymax - _ARROW_LENGTH),
        (dim_x, ymax),  # close polygon
    ]

    # Text rotated 90°, centred vertically, 1.5 mm to the left of the dim line
    label = TextLabel(
        position=(dim_x - 1.5, (ymin + ymax) / 2),
        text=_fmt(value),
        height_mm=text_height,
        rotation_deg=90.0,
        anchor="middle",
    )

    return DimensionEntity(
        kind="linear-v",
        value_mm=value,
        lines=lines,
        arrows=[bottom_arrow, top_arrow],
        label=label,
    )


# ---------------------------------------------------------------------------
# Circle callouts (P1.5)
# ---------------------------------------------------------------------------

def _make_circle_dims(
    circles: list[CircleRecord],
    view_bbox: tuple[float, float, float, float],
    options: DimensionOptions,
    value_scale: float = 1.0,
) -> tuple[list[DimensionEntity], int]:
    """Build ISO 128 centerlines + ladder callouts + hole-location dims.

    Deduplication: circles sharing identical center AND radius (rounded to 3 dp)
    are collapsed — handles the common case of the same edge in visible + hidden.

    Grouping: circles with equal radius (round to 3 dp) form a group.
    Each group gets ONE callout ("4× Ø16" when count > 1, "Ø16" when count = 1)
    on the representative instance (nearest to view bbox bottom-left).
    ISO 128 centerlines (dash-dot, extending _CENTERLINE_OVERSHOOT past the edge)
    are emitted for EVERY circle in every group.

    Ladder layout (FIX 3):
    All callout labels stack vertically to the RIGHT of the view.  Labels are
    sorted by representative circle y (topmost circle → topmost rung) to
    minimise leader crossings.  Rungs are centred on the view's vertical midpoint
    with pitch _LADDER_PITCH.  Each rung gets a polyline leader:
      circle_edge → diagonal to (xmax+_LADDER_ELBOW_X, rung_y)
                  → horizontal to (xmax+_LADDER_X_GAP, rung_y).
    Filled arrowhead at the circle end.

    Location dims (FIX 3.5b):
    For each full-circle group, TWO linear dims locate the representative center
    from the datum edges — horizontal from LEFT bbox edge (below the view) and
    vertical from BOTTOM bbox edge (left of the view).  Each group uses an
    INCREMENTAL tier so that labels never overlap:
      group 0 → tier 2 (offset = _DIM_OFFSET_FIRST + 1×_DIM_OFFSET_STEP)
      group 1 → tier 3 (offset = _DIM_OFFSET_FIRST + 2×_DIM_OFFSET_STEP)
      …

    Cap: max_circle_callouts limits the number of GROUPS annotated; largest
    radii preferred.  Circles with radius < _MIN_CIRCLE_RADIUS are skipped.

    Returns (entities, n_dropped_groups).
    """
    xmin, ymin, xmax, ymax = view_bbox
    view_mid_y = (ymin + ymax) / 2.0

    # 1. Deduplicate by (cx, cy, radius)
    seen: dict[tuple, CircleRecord] = {}
    for c in circles:
        if c.radius < _MIN_CIRCLE_RADIUS:
            continue
        key = (round(c.center[0], 3), round(c.center[1], 3), round(c.radius, 3))
        if key not in seen:
            seen[key] = c
    unique = list(seen.values())

    # 2. Group by radius
    groups: dict[float, list[CircleRecord]] = {}
    for c in unique:
        r_key = round(c.radius, 3)
        groups.setdefault(r_key, []).append(c)

    # 3. Sort groups by radius descending and apply cap
    sorted_groups = sorted(groups.values(), key=lambda g: g[0].radius, reverse=True)
    n_dropped = max(0, len(sorted_groups) - options.max_circle_callouts)
    sorted_groups = sorted_groups[: options.max_circle_callouts]

    # 4. Find representative for each group, then sort by rep y desc (topmost → top rung)
    group_reps: list[tuple[list[CircleRecord], CircleRecord]] = []
    for group in sorted_groups:
        rep = min(group, key=lambda c: math.hypot(c.center[0] - xmin, c.center[1] - ymin))
        group_reps.append((group, rep))
    group_reps.sort(key=lambda gr: gr[1].center[1], reverse=True)

    # 5. Compute rung y positions centred around view vertical midpoint
    n = len(group_reps)
    top_rung_y = view_mid_y + ((n - 1) / 2.0) * _LADDER_PITCH
    rung_ys = [top_rung_y - i * _LADDER_PITCH for i in range(n)]

    dims: list[DimensionEntity] = []

    for ladder_idx, ((group, rep), rung_y) in enumerate(zip(group_reps, rung_ys)):
        r = group[0].radius

        # ISO 128 centerlines for EVERY circle in the group
        for c in group:
            cx, cy = c.center
            ext = r + _CENTERLINE_OVERSHOOT
            dims.append(DimensionEntity(
                kind="centerline",
                value_mm=r * value_scale,
                lines=[
                    ((cx - ext, cy), (cx + ext, cy)),  # horizontal dash-dot
                    ((cx, cy - ext), (cx, cy + ext)),  # vertical dash-dot
                ],
                linetype="dashdot",
            ))

        cx, cy = rep.center
        count = len(group)

        # --- Ladder callout (FIX 3) ---
        # Leader: circle edge → diagonal to elbow → horizontal to label
        elbow_x = xmax + _LADDER_ELBOW_X
        label_x = xmax + _LADDER_X_GAP

        # Direction from circle center toward elbow
        dx = elbow_x - cx
        dy = rung_y - cy
        dist = math.hypot(dx, dy)
        if dist < 1e-9:
            # Fallback: point directly right
            edge_x = cx + r
            edge_y = cy
            arrow_dx, arrow_dy = 1.0, 0.0
        else:
            edge_x = cx + r * dx / dist
            edge_y = cy + r * dy / dist
            arrow_dx, arrow_dy = dx / dist, dy / dist

        # Perpendicular to arrow direction (for arrowhead width)
        perp_x, perp_y = -arrow_dy, arrow_dx

        arrow = [
            (edge_x, edge_y),
            (edge_x - arrow_dx * _ARROW_LENGTH + perp_x * _ARROW_HALF_WIDTH,
             edge_y - arrow_dy * _ARROW_LENGTH + perp_y * _ARROW_HALF_WIDTH),
            (edge_x - arrow_dx * _ARROW_LENGTH - perp_x * _ARROW_HALF_WIDTH,
             edge_y - arrow_dy * _ARROW_LENGTH - perp_y * _ARROW_HALF_WIDTH),
            (edge_x, edge_y),  # close
        ]

        if rep.is_full_circle:
            kind = "diameter"
            diam_str = _fmt(r * 2 * value_scale)
            text = f"{count}× Ø{diam_str}" if count > 1 else f"Ø{diam_str}"
            value = r * 2 * value_scale
        else:
            kind = "radius"
            rad_str = _fmt(r * value_scale)
            text = f"{count}× R{rad_str}" if count > 1 else f"R{rad_str}"
            value = r * value_scale

        label = TextLabel(
            position=(label_x, rung_y + 1.0),
            text=text,
            height_mm=options.text_height,
            rotation_deg=0.0,
            anchor="start",
        )
        dims.append(DimensionEntity(
            kind=kind,
            value_mm=value,
            lines=[
                ((edge_x, edge_y), (elbow_x, rung_y)),         # diagonal leader
                ((elbow_x, rung_y), (label_x, rung_y)),         # short horizontal
            ],
            arrows=[arrow],
            label=label,
        ))

        # --- Hole location dims (full circles only, FIX 3.5b: staggered tiers) ---
        # group i → tier (i+2): tier 2 = _DIM_OFFSET_FIRST + 1*_DIM_OFFSET_STEP, etc.
        if rep.is_full_circle:
            loc_offset = _DIM_OFFSET_FIRST + (ladder_idx + 1) * _DIM_OFFSET_STEP
            dims.append(_make_linear_h(
                xmin, cx, ymin, loc_offset, options.text_height, value_scale
            ))
            dims.append(_make_linear_v(
                ymin, cy, xmin, loc_offset, options.text_height, value_scale
            ))

    return dims, n_dropped


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def dimension_view(
    vp: ViewProjection,
    options: DimensionOptions,
    *,
    overall_h_offset: float | None = None,
    overall_v_offset: float | None = None,
    value_scale: float = 1.0,
) -> DimensionedView:
    """Dimension a single ViewProjection.

    ISO view: always returns an empty DimensionedView (no dims by convention).

    overall_h_offset: if set, places a horizontal overall dim this many mm below
        the bbox.  Use _DIM_OFFSET_FIRST for the first dim, then add
        _DIM_OFFSET_STEP for each stacked parallel dim on the same side.
    overall_v_offset: same convention, to the left of the bbox.

    value_scale: multiply every measured length before writing value_mm and the
        label text.  Default 1.0 (geometry in model space).  Pass 1/layout_scale
        when geometry has been pre-scaled to sheet mm so labels stay model-true.

    When called from dimension_part() the offsets are set automatically;
    callers who want to stack additional dims can compute
    _DIM_OFFSET_FIRST + N * _DIM_OFFSET_STEP themselves.
    """
    if vp.view == ViewName.ISO:
        return DimensionedView(projection=vp, dimensions=[])

    dims: list[DimensionEntity] = []
    xmin, ymin, xmax, ymax = vp.bbox

    if options.include_overall:
        if overall_h_offset is not None:
            dims.append(
                _make_linear_h(
                    xmin, xmax, ymin, overall_h_offset, options.text_height, value_scale
                )
            )
        if overall_v_offset is not None:
            dims.append(
                _make_linear_v(
                    ymin, ymax, xmin, overall_v_offset, options.text_height, value_scale
                )
            )

    if options.include_circles:
        circle_dims, _ = _make_circle_dims(vp.circles, vp.bbox, options, value_scale)
        dims.extend(circle_dims)

    return DimensionedView(projection=vp, dimensions=dims)


def dimension_part(
    part: PartProjection,
    options: DimensionOptions | None = None,
    value_scale: float = 1.0,
) -> list[DimensionedView]:
    """Dimension all views in a PartProjection with cross-view deduplication.

    Placement strategy (ISO third-angle convention):
    ─ FRONT: overall width  → linear-h, 8 mm below the bbox
             overall height → linear-v, 8 mm left of the bbox
    ─ TOP:   overall depth  → linear-v, 8 mm left of the bbox
             (depth = TOP bbox height = Y extent)
    ─ RIGHT: no overall dims (width / height already on FRONT)
    ─ ISO:   no dims at all

    value_scale: multiply every measured length before writing value_mm and the
        label text.  Default 1.0 (geometry in model space).  Pass 1/layout_scale
        when geometry has been pre-scaled to sheet mm so labels stay model-true.

    Stacking mechanism: each call to _make_linear_h / _make_linear_v accepts an
    explicit offset so callers can place multiple parallel dims at
    _DIM_OFFSET_FIRST, _DIM_OFFSET_FIRST + _DIM_OFFSET_STEP, … without
    overlap.  dimension_part places exactly one dim per side so stacking is not
    exercised here; see dimension_view() for the parameter contract.
    """
    if options is None:
        options = DimensionOptions()

    result: list[DimensionedView] = []

    for vp in part.views:
        if vp.view == ViewName.ISO:
            result.append(DimensionedView(projection=vp, dimensions=[]))
            continue

        h_off: float | None = None
        v_off: float | None = None

        if options.include_overall:
            if vp.view == ViewName.FRONT:
                h_off = _DIM_OFFSET_FIRST  # width: below
                v_off = _DIM_OFFSET_FIRST  # height: left
            elif vp.view == ViewName.TOP:
                v_off = _DIM_OFFSET_FIRST  # depth: left
            # RIGHT: no overall dims (deduped — width/height on FRONT)

        result.append(
            dimension_view(
                vp,
                options,
                overall_h_offset=h_off,
                overall_v_offset=v_off,
                value_scale=value_scale,
            )
        )

    return result
