"""tests/test_drawing_dimensioner.py — P1.4 + P1.5 dimensioner unit tests.

All ViewProjection objects are synthetic (hand-built) — no OCC dependency.
Run from cad-backend/:
    conda run -n forgecad python -m pytest tests/test_drawing_dimensioner.py -v
"""
from __future__ import annotations

import math
import sys
import os

# Ensure cad-backend/ is on sys.path when pytest discovers the file.
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest

from app.core.drawing.types import (
    CircleRecord,
    PartProjection,
    Polyline2D,
    ViewName,
    ViewProjection,
)
from app.core.drawing.dimensioner import (
    DimensionOptions,
    _DIM_OFFSET_FIRST,
    _DIM_OFFSET_STEP,
    _make_linear_h,
    _make_linear_v,
    dimension_part,
    dimension_view,
)


# ---------------------------------------------------------------------------
# Fixture helpers
# ---------------------------------------------------------------------------

def make_vp(
    view: ViewName,
    bbox: tuple[float, float, float, float],
    circles: list[CircleRecord] | None = None,
) -> ViewProjection:
    """Minimal hand-built ViewProjection for testing."""
    return ViewProjection(
        view=view,
        visible=[],
        hidden=[],
        circles=circles or [],
        bbox=bbox,
        source_kind="brep",
    )


def box_part() -> PartProjection:
    """Synthetic 100 × 50 × 20 box with four views (no circles).

    FRONT bbox: width=100, height=20 (xmin=0, ymin=0, xmax=100, ymax=20)
    TOP   bbox: width=100, height=50 (depth along Y)
    RIGHT bbox: width=20,  height=50
    ISO   bbox: 120 × 80  (notional — no dims expected)
    """
    front = make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 20.0))
    top   = make_vp(ViewName.TOP,   (0.0, 0.0, 100.0, 50.0))
    right = make_vp(ViewName.RIGHT, (0.0, 0.0,  20.0, 50.0))
    iso   = make_vp(ViewName.ISO,   (0.0, 0.0, 120.0, 80.0))
    return PartProjection(
        views=[front, top, right, iso],
        bbox3d=(0.0, 0.0, 0.0, 100.0, 50.0, 20.0),
        source_kind="brep",
    )


# ---------------------------------------------------------------------------
# P1.4 — Overall dimensions
# ---------------------------------------------------------------------------

class TestBoxOverallDims:
    """Verify overall dim count, placement, and stacking for a simple box part."""

    def test_exactly_three_overall_dims_across_all_views(self):
        """FRONT+TOP together yield exactly 3 overall dims: width, height, depth."""
        results = dimension_part(box_part())
        overall = [
            d
            for dv in results
            for d in dv.dimensions
            if d.kind in ("linear-h", "linear-v")
        ]
        assert len(overall) == 3

    def test_front_has_width_linear_h(self):
        """FRONT has exactly 1 linear-h dim with value 100 (width)."""
        results = dimension_part(box_part())
        front_dv = next(dv for dv in results if dv.projection.view == ViewName.FRONT)
        hs = [d for d in front_dv.dimensions if d.kind == "linear-h"]
        assert len(hs) == 1
        assert hs[0].value_mm == pytest.approx(100.0)

    def test_front_has_height_linear_v(self):
        """FRONT has exactly 1 linear-v dim with value 20 (height)."""
        results = dimension_part(box_part())
        front_dv = next(dv for dv in results if dv.projection.view == ViewName.FRONT)
        vs = [d for d in front_dv.dimensions if d.kind == "linear-v"]
        assert len(vs) == 1
        assert vs[0].value_mm == pytest.approx(20.0)

    def test_top_has_depth_linear_v_only(self):
        """TOP has exactly 1 linear-v dim (depth=50) and 0 linear-h dims."""
        results = dimension_part(box_part())
        top_dv = next(dv for dv in results if dv.projection.view == ViewName.TOP)
        hs = [d for d in top_dv.dimensions if d.kind == "linear-h"]
        vs = [d for d in top_dv.dimensions if d.kind == "linear-v"]
        assert len(hs) == 0
        assert len(vs) == 1
        assert vs[0].value_mm == pytest.approx(50.0)

    def test_right_has_no_overall_dims(self):
        """RIGHT view carries zero overall dims (deduped — width/height on FRONT)."""
        results = dimension_part(box_part())
        right_dv = next(dv for dv in results if dv.projection.view == ViewName.RIGHT)
        overall = [d for d in right_dv.dimensions if d.kind in ("linear-h", "linear-v")]
        assert len(overall) == 0

    def test_iso_has_zero_dims(self):
        """ISO view has zero dimensions regardless of options."""
        results = dimension_part(box_part())
        iso_dv = next(dv for dv in results if dv.projection.view == ViewName.ISO)
        assert len(iso_dv.dimensions) == 0

    def test_iso_ignores_explicit_offsets(self):
        """dimension_view on ISO returns empty even when offsets are provided."""
        vp = make_vp(ViewName.ISO, (0.0, 0.0, 80.0, 60.0))
        opts = DimensionOptions(include_overall=True, include_circles=True)
        dv = dimension_view(vp, opts, overall_h_offset=8.0, overall_v_offset=8.0)
        assert len(dv.dimensions) == 0

    def test_no_dim_line_endpoint_inside_front_bbox(self):
        """Every endpoint of every dimension-entity line segment lies outside the FRONT bbox."""
        results = dimension_part(box_part(), DimensionOptions(include_circles=False))
        front_dv = next(dv for dv in results if dv.projection.view == ViewName.FRONT)
        xmin, ymin, xmax, ymax = front_dv.projection.bbox

        def inside(pt: tuple[float, float]) -> bool:
            x, y = pt
            return xmin <= x <= xmax and ymin <= y <= ymax

        for d in front_dv.dimensions:
            for (p1, p2) in d.lines:
                assert not inside(p1), (
                    f"Line endpoint {p1} falls inside bbox {front_dv.projection.bbox}"
                )
                assert not inside(p2), (
                    f"Line endpoint {p2} falls inside bbox {front_dv.projection.bbox}"
                )

    def test_text_label_outside_front_bbox(self):
        """Text label positions for FRONT overall dims are outside the FRONT bbox."""
        results = dimension_part(box_part(), DimensionOptions(include_circles=False))
        front_dv = next(dv for dv in results if dv.projection.view == ViewName.FRONT)
        xmin, ymin, xmax, ymax = front_dv.projection.bbox

        def inside(pt: tuple[float, float]) -> bool:
            x, y = pt
            return xmin <= x <= xmax and ymin <= y <= ymax

        for d in front_dv.dimensions:
            if d.label is not None:
                assert not inside(d.label.position), (
                    f"Label '{d.label.text}' at {d.label.position} is inside bbox "
                    f"{front_dv.projection.bbox}"
                )

    def test_stacked_dims_same_side_have_distinct_offsets(self):
        """Two horizontal dims on the same side of the same view have different dim-line y."""
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 50.0))
        xmin, ymin, xmax, _ = vp.bbox

        d1 = _make_linear_h(xmin, xmax, ymin, _DIM_OFFSET_FIRST, 3.5)
        d2 = _make_linear_h(xmin, xmax, ymin, _DIM_OFFSET_FIRST + _DIM_OFFSET_STEP, 3.5)

        # The dimension line is the third line in each entity (index 2)
        dim_line_y1 = d1.lines[2][0][1]  # y-coord of left end
        dim_line_y2 = d2.lines[2][0][1]

        assert dim_line_y1 != dim_line_y2, "Stacked dims must not share the same dim-line position"
        assert abs(dim_line_y2 - dim_line_y1) == pytest.approx(_DIM_OFFSET_STEP), (
            f"Expected stacking increment {_DIM_OFFSET_STEP}, got {abs(dim_line_y2 - dim_line_y1)}"
        )

    def test_stacked_vertical_dims_have_distinct_offsets(self):
        """Two vertical dims stacked on the same side have different dim-line x."""
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 50.0))
        xmin, ymin, _, ymax = vp.bbox

        d1 = _make_linear_v(ymin, ymax, xmin, _DIM_OFFSET_FIRST, 3.5)
        d2 = _make_linear_v(ymin, ymax, xmin, _DIM_OFFSET_FIRST + _DIM_OFFSET_STEP, 3.5)

        dim_line_x1 = d1.lines[2][0][0]  # x-coord of bottom end
        dim_line_x2 = d2.lines[2][0][0]

        assert dim_line_x1 != dim_line_x2
        assert abs(dim_line_x2 - dim_line_x1) == pytest.approx(_DIM_OFFSET_STEP)

    def test_value_formatting_integer(self):
        """Whole-number values format without decimal point."""
        d = _make_linear_h(0.0, 100.0, 0.0, _DIM_OFFSET_FIRST, 3.5)
        assert d.label is not None
        assert d.label.text == "100"

    def test_value_formatting_decimal(self):
        """Decimal values format without trailing zeros."""
        d = _make_linear_h(0.0, 12.5, 0.0, _DIM_OFFSET_FIRST, 3.5)
        assert d.label is not None
        assert d.label.text == "12.5"

    def test_horizontal_dim_text_rotated_zero(self):
        """Horizontal dim text has rotation_deg == 0."""
        d = _make_linear_h(0.0, 100.0, 0.0, _DIM_OFFSET_FIRST, 3.5)
        assert d.label is not None
        assert d.label.rotation_deg == 0.0

    def test_vertical_dim_text_rotated_90(self):
        """Vertical dim text has rotation_deg == 90 (ISO: text beside the line)."""
        d = _make_linear_v(0.0, 50.0, 0.0, _DIM_OFFSET_FIRST, 3.5)
        assert d.label is not None
        assert d.label.rotation_deg == 90.0

    def test_arrowheads_are_closed_polygons(self):
        """Each arrowhead polygon is closed (first point == last point)."""
        d = _make_linear_h(0.0, 100.0, 0.0, _DIM_OFFSET_FIRST, 3.5)
        for arrow in d.arrows:
            assert len(arrow) >= 4, "Arrowhead must have at least 4 points (tip + 2 base + close)"
            assert arrow[0] == arrow[-1], "Arrowhead polygon must be closed"

    def test_include_overall_false_skips_linear_dims(self):
        """With include_overall=False, dimension_part produces no linear dims."""
        results = dimension_part(box_part(), DimensionOptions(include_overall=False))
        overall = [
            d for dv in results for d in dv.dimensions
            if d.kind in ("linear-h", "linear-v")
        ]
        assert len(overall) == 0


# ---------------------------------------------------------------------------
# P1.5 — Circle callouts and center marks
# ---------------------------------------------------------------------------

def _make_circle_view(
    n: int,
    radius: float,
    full: bool = True,
    x_spacing: float = 20.0,
) -> ViewProjection:
    """ViewProjection with n circles of given radius at distinct x positions."""
    circles = [
        CircleRecord(
            center=(float(i * x_spacing), 0.0),
            radius=radius,
            is_full_circle=full,
            hidden=False,
        )
        for i in range(n)
    ]
    if circles:
        xmax = max(c.center[0] for c in circles) + radius + 5.0
    else:
        xmax = 10.0
    bbox = (0.0, -(radius + 5.0), xmax, radius + 5.0)
    return make_vp(ViewName.FRONT, bbox, circles=circles)


class TestCircleCallouts:
    """P1.5: diameter/radius callouts, center marks, dedup, cap, skip-tiny."""

    def test_four_circles_yield_one_grouped_diameter_callout(self):
        """4 full circles of equal radius 8 → ONE grouped callout (same radius group)."""
        vp = _make_circle_view(4, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1

    def test_diameter_text_is_4x_ø16(self):
        """4 full circles of radius 8 same group → label text '4× Ø16'."""
        vp = _make_circle_view(4, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        assert diam_dims[0].label is not None
        assert diam_dims[0].label.text == "4× Ø16"

    def test_cap_respected_12_of_30(self):
        """30 unique circles → exactly 12 diameter callouts when cap is 12."""
        circles = [
            CircleRecord(
                center=(float(i * 15), 0.0),
                radius=float(i + 1),
                is_full_circle=True,
                hidden=False,
            )
            for i in range(30)
        ]
        xmax = max(c.center[0] for c in circles) + 35.0
        vp = make_vp(ViewName.FRONT, (0.0, -35.0, xmax, 35.0), circles=circles)
        opts = DimensionOptions(
            include_overall=False, include_circles=True, max_circle_callouts=12
        )
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 12

    def test_cap_prefers_larger_radii(self):
        """With cap=12 from 30 circles (radius 1..30), kept radii are the 12 largest."""
        circles = [
            CircleRecord(
                center=(float(i * 15), 0.0),
                radius=float(i + 1),   # radii 1, 2, …, 30
                is_full_circle=True,
                hidden=False,
            )
            for i in range(30)
        ]
        xmax = max(c.center[0] for c in circles) + 35.0
        vp = make_vp(ViewName.FRONT, (0.0, -35.0, xmax, 35.0), circles=circles)
        opts = DimensionOptions(
            include_overall=False, include_circles=True, max_circle_callouts=12
        )
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        kept_diameters = {d.value_mm for d in diam_dims}
        # Top 12 radii are 19..30; their diameters are 38..60
        min_kept_diameter = min(kept_diameters)
        assert min_kept_diameter >= 2 * 19, (
            f"Cap should prefer larger radii; min kept diameter was {min_kept_diameter}"
        )

    def test_dedupe_visible_and_hidden_same_center_radius(self):
        """Visible + hidden circle at same (center, radius) → 1 callout, not 2."""
        circles = [
            CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=True),
        ]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1

    def test_dedupe_does_not_collapse_different_centers(self):
        """Circles at different centers with same radius → ONE grouped callout '2× Ø10'."""
        circles = [
            CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(20.0, 0.0), radius=5.0, is_full_circle=True, hidden=False),
        ]
        vp = make_vp(ViewName.FRONT, (-6.0, -6.0, 26.0, 6.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        # Same radius → grouped into ONE callout showing count
        assert len(diam_dims) == 1
        assert diam_dims[0].label is not None
        assert diam_dims[0].label.text == "2× Ø10"

    def test_arc_yields_radius_callout(self):
        """Non-full-circle arc → kind='radius', label text 'R5'."""
        circles = [
            CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=False, hidden=False)
        ]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        rad_dims = [d for d in dv.dimensions if d.kind == "radius"]
        assert len(rad_dims) == 1
        assert rad_dims[0].label is not None
        assert rad_dims[0].label.text == "R5"

    def test_skip_tiny_circles_below_05mm(self):
        """Circles with radius < 0.5 mm are skipped; larger ones still annotated."""
        circles = [
            CircleRecord(center=(0.0, 0.0), radius=0.3, is_full_circle=True, hidden=False),
            CircleRecord(center=(10.0, 0.0), radius=5.0, is_full_circle=True, hidden=False),
        ]
        vp = make_vp(ViewName.FRONT, (-1.0, -6.0, 16.0, 6.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        assert diam_dims[0].value_mm == pytest.approx(10.0)

    def test_centerlines_on_every_circle(self):
        """Each unique circle (after dedup) receives exactly one ISO 128 centerline entity."""
        vp = _make_circle_view(4, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        # 4 circles of same radius → 1 group → 4 centerline entities (one per circle)
        centerlines = [d for d in dv.dimensions if d.kind == "centerline"]
        assert len(centerlines) == 4

    def test_centerline_has_two_lines_and_dashdot(self):
        """Centerline entity has exactly 2 lines and linetype='dashdot'."""
        circles = [CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=False)]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        centerlines = [d for d in dv.dimensions if d.kind == "centerline"]
        assert len(centerlines) == 1
        assert len(centerlines[0].lines) == 2
        assert centerlines[0].linetype == "dashdot"

    def test_centerline_extends_3mm_past_circle(self):
        """ISO 128: centerlines extend _CENTERLINE_OVERSHOOT (3 mm) beyond the circle edge."""
        r = 5.0
        circles = [CircleRecord(center=(0.0, 0.0), radius=r, is_full_circle=True, hidden=False)]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        cl = next(d for d in dv.dimensions if d.kind == "centerline")
        # Horizontal line: x span should be 2 * (r + 3.0)
        h_line = cl.lines[0]
        span = abs(h_line[1][0] - h_line[0][0])
        assert span >= 2 * (r + 3.0) - 1e-9

    def test_callout_leader_label_outside_bbox(self):
        """Diameter callout text label position is outside the view bbox."""
        vp = _make_circle_view(1, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        xmin, ymin, xmax, ymax = vp.bbox

        def inside(pt: tuple[float, float]) -> bool:
            x, y = pt
            return xmin <= x <= xmax and ymin <= y <= ymax

        for d in (d for d in dv.dimensions if d.kind == "diameter"):
            assert d.label is not None
            assert not inside(d.label.position), (
                f"Callout label at {d.label.position} is inside bbox {vp.bbox}"
            )

    def test_include_circles_false_skips_callouts(self):
        """With include_circles=False, no circle entities are emitted."""
        vp = _make_circle_view(4, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=False)
        dv = dimension_view(vp, opts)
        circle_ents = [
            d for d in dv.dimensions
            if d.kind in ("diameter", "radius", "centerline")
        ]
        assert len(circle_ents) == 0

    def test_cap_and_dedup_combined(self):
        """Visible+hidden dupes are collapsed before the cap is applied."""
        # 8 unique circles (each with a hidden twin) + cap=5 → 5 callouts
        circles = []
        for i in range(8):
            circles.append(
                CircleRecord(center=(float(i * 15), 0.0), radius=float(i + 1),
                             is_full_circle=True, hidden=False)
            )
            circles.append(
                CircleRecord(center=(float(i * 15), 0.0), radius=float(i + 1),
                             is_full_circle=True, hidden=True)
            )
        xmax = 7 * 15 + 9 + 5
        vp = make_vp(ViewName.FRONT, (0.0, -14.0, float(xmax), 14.0), circles=circles)
        opts = DimensionOptions(
            include_overall=False, include_circles=True, max_circle_callouts=5
        )
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 5


# ---------------------------------------------------------------------------
# Edge-case / integration
# ---------------------------------------------------------------------------

class TestEdgeCases:

    def test_empty_part_returns_empty_lists(self):
        """PartProjection with no views returns an empty list."""
        part = PartProjection(views=[], bbox3d=(0, 0, 0, 0, 0, 0), source_kind="brep")
        assert dimension_part(part) == []

    def test_front_view_only_still_gives_two_overall_dims(self):
        """A PartProjection with only a FRONT view still gets width + height."""
        front = make_vp(ViewName.FRONT, (0.0, 0.0, 50.0, 30.0))
        part = PartProjection(views=[front], bbox3d=(0, 0, 0, 50, 0, 30), source_kind="brep")
        results = dimension_part(part)
        assert len(results) == 1
        overall = [d for d in results[0].dimensions if d.kind in ("linear-h", "linear-v")]
        assert len(overall) == 2

    def test_options_none_uses_defaults(self):
        """Calling dimension_part with options=None applies DimensionOptions defaults."""
        results = dimension_part(box_part(), None)
        overall = [
            d for dv in results for d in dv.dimensions
            if d.kind in ("linear-h", "linear-v")
        ]
        assert len(overall) == 3  # defaults: include_overall=True

    def test_dim_entity_value_matches_bbox(self):
        """DimensionEntity.value_mm matches the actual bbox dimension."""
        front = make_vp(ViewName.FRONT, (5.0, 10.0, 55.0, 40.0))
        part = PartProjection(views=[front], bbox3d=(5, 0, 10, 55, 0, 40), source_kind="brep")
        results = dimension_part(part)
        dv = results[0]
        h = next(d for d in dv.dimensions if d.kind == "linear-h")
        v = next(d for d in dv.dimensions if d.kind == "linear-v")
        assert h.value_mm == pytest.approx(50.0)   # 55 - 5
        assert v.value_mm == pytest.approx(30.0)   # 40 - 10

    def test_zero_circles_with_include_circles_true(self):
        """View with no circles + include_circles=True → no circle entities."""
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 50.0))
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        assert len(dv.dimensions) == 0


# ---------------------------------------------------------------------------
# value_scale tests (Step 1 of P1.6 — layout.py uses this for model-true labels)
# ---------------------------------------------------------------------------

class TestValueScale:
    """value_scale multiplies the measured length to produce model-true labels."""

    def test_linear_h_value_scale_doubles_label(self):
        """Bbox width 50 mm + value_scale=2.0 → label '100', value_mm=100."""
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 50.0, 30.0))
        opts = DimensionOptions(include_overall=True, include_circles=False)
        dv = dimension_view(vp, opts, overall_h_offset=_DIM_OFFSET_FIRST, value_scale=2.0)
        h_dims = [d for d in dv.dimensions if d.kind == "linear-h"]
        assert len(h_dims) == 1
        assert h_dims[0].value_mm == pytest.approx(100.0)
        assert h_dims[0].label is not None
        assert h_dims[0].label.text == "100"

    def test_linear_v_value_scale_doubles_label(self):
        """Bbox height 30 mm + value_scale=2.0 → label '60', value_mm=60."""
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 50.0, 30.0))
        opts = DimensionOptions(include_overall=True, include_circles=False)
        dv = dimension_view(vp, opts, overall_v_offset=_DIM_OFFSET_FIRST, value_scale=2.0)
        v_dims = [d for d in dv.dimensions if d.kind == "linear-v"]
        assert len(v_dims) == 1
        assert v_dims[0].value_mm == pytest.approx(60.0)
        assert v_dims[0].label is not None
        assert v_dims[0].label.text == "60"

    def test_circle_diameter_label_with_value_scale(self):
        """Circle radius 5 (scaled sheet mm) + value_scale=2.0 → label 'Ø20', value_mm=20."""
        circles = [
            CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=False)
        ]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts, value_scale=2.0)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        assert diam_dims[0].value_mm == pytest.approx(20.0)
        assert diam_dims[0].label is not None
        assert diam_dims[0].label.text == "Ø20"


# ---------------------------------------------------------------------------
# QUAL.1 — new production-quality tests
# ---------------------------------------------------------------------------

class TestLocationDims:
    """Hole-location dims: one pair per radius-group, model-true at any scale."""

    def _four_holes_vp(self, value_scale: float = 1.0):
        """4 Ø8 holes at (20,15) (80,15) (20,35) (80,35), bbox 0-100 × 0-50."""
        circles = [
            CircleRecord(center=(20.0, 15.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(80.0, 15.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(20.0, 35.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(80.0, 35.0), radius=4.0, is_full_circle=True, hidden=False),
        ]
        return make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 50.0), circles=circles)

    def test_one_location_dim_pair_per_group(self):
        """4 same-radius circles → 1 group → exactly 1 loc-X and 1 loc-Y dim."""
        vp = self._four_holes_vp()
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        # Location dims are linear-h and linear-v (from the inner _make_circle_dims call)
        # The overall dims are not requested here, so all linears come from location dims
        loc_h = [d for d in dv.dimensions if d.kind == "linear-h"]
        loc_v = [d for d in dv.dimensions if d.kind == "linear-v"]
        assert len(loc_h) == 1, f"Expected 1 loc-X dim, got {len(loc_h)}"
        assert len(loc_v) == 1, f"Expected 1 loc-Y dim, got {len(loc_v)}"

    def test_location_dim_model_true_at_1to2(self):
        """At value_scale=2 (geometry halved for 1:2 sheet), location labels read model distances."""
        vp = self._four_holes_vp()
        # Scale geometry to half (as layout would at 1:2 scale), value_scale=2.0
        from app.core.drawing.layout import scale_projection
        scaled_vp = scale_projection(vp, 0.5)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(scaled_vp, opts, value_scale=2.0)
        loc_h = [d for d in dv.dimensions if d.kind == "linear-h"]
        loc_v = [d for d in dv.dimensions if d.kind == "linear-v"]
        assert len(loc_h) == 1 and len(loc_v) == 1
        # Representative is nearest (0,0): that is (20,15). X=20, Y=15 model-true.
        assert loc_h[0].value_mm == pytest.approx(20.0), f"loc-X should be 20, got {loc_h[0].value_mm}"
        assert loc_v[0].value_mm == pytest.approx(15.0), f"loc-Y should be 15, got {loc_v[0].value_mm}"

    def test_two_groups_two_location_pairs(self):
        """Two distinct radius groups → 2 loc-X and 2 loc-Y dims."""
        circles = [
            CircleRecord(center=(20.0, 15.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(50.0, 25.0), radius=8.0, is_full_circle=True, hidden=False),
        ]
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 100.0, 50.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        loc_h = [d for d in dv.dimensions if d.kind == "linear-h"]
        loc_v = [d for d in dv.dimensions if d.kind == "linear-v"]
        assert len(loc_h) == 2
        assert len(loc_v) == 2

    def test_arc_groups_no_location_dims(self):
        """Arc (non-full-circle) groups do NOT get location dims."""
        circles = [
            CircleRecord(center=(10.0, 10.0), radius=5.0, is_full_circle=False, hidden=False),
        ]
        vp = make_vp(ViewName.FRONT, (0.0, 0.0, 30.0, 30.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        loc_dims = [d for d in dv.dimensions if d.kind in ("linear-h", "linear-v")]
        assert len(loc_dims) == 0


class TestGroupedCallouts:
    """Grouped callout text format and cap counting."""

    def test_single_circle_no_count_prefix(self):
        """1 circle → label 'Ø10' (no count prefix)."""
        circles = [CircleRecord(center=(0.0, 0.0), radius=5.0, is_full_circle=True, hidden=False)]
        vp = make_vp(ViewName.FRONT, (-10.0, -10.0, 10.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        assert diam_dims[0].label.text == "Ø10"

    def test_four_same_radius_grouped_callout(self):
        """4 circles same radius → 1 callout '4× Ø16'."""
        vp = _make_circle_view(4, 8.0)
        opts = DimensionOptions(include_overall=False, include_circles=True)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        assert diam_dims[0].label.text == "4× Ø16"

    def test_cap_counts_groups_not_circles(self):
        """With 2 groups (radii 4 + 8), cap=1 → only 1 callout (largest group by radius)."""
        circles = [
            CircleRecord(center=(0.0, 0.0),  radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(20.0, 0.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(40.0, 0.0), radius=8.0, is_full_circle=True, hidden=False),
        ]
        vp = make_vp(ViewName.FRONT, (-5.0, -10.0, 50.0, 10.0), circles=circles)
        opts = DimensionOptions(include_overall=False, include_circles=True, max_circle_callouts=1)
        dv = dimension_view(vp, opts)
        diam_dims = [d for d in dv.dimensions if d.kind == "diameter"]
        assert len(diam_dims) == 1
        # Cap=1 keeps only the largest radius group (r=8)
        assert diam_dims[0].value_mm == pytest.approx(16.0)


# ---------------------------------------------------------------------------
# QUAL.2 FIX 3 — ladder callouts (labels stacked right of the view)
# ---------------------------------------------------------------------------

from app.core.drawing.dimensioner import (  # noqa: E402
    _LADDER_PITCH,
    _LADDER_X_GAP,
    dimension_view,
)


class TestLadderCallouts:
    def _vp(self) -> ViewProjection:
        rect = Polyline2D(points=[(0, 0), (60, 0), (60, 40), (0, 40), (0, 0)])
        circles = [
            CircleRecord(center=(30.0, 20.0), radius=8.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(10.0, 10.0), radius=4.0, is_full_circle=True, hidden=False),
            CircleRecord(center=(50.0, 10.0), radius=4.0, is_full_circle=True, hidden=False),
        ]
        return ViewProjection(
            view=ViewName.TOP,
            visible=[rect],
            hidden=[],
            circles=circles,
            bbox=(0.0, 0.0, 60.0, 40.0),
            source_kind="brep",
        )

    def _diameter_dims(self):
        dv = dimension_view(self._vp(), DimensionOptions(include_overall=False))
        return [d for d in dv.dimensions if d.kind == "diameter"]

    def test_one_callout_per_radius_group(self):
        assert len(self._diameter_dims()) == 2

    def test_labels_anchor_start_right_of_view(self):
        for d in self._diameter_dims():
            assert d.label is not None
            assert d.label.anchor == "start"
            assert d.label.position[0] >= 60.0 + _LADDER_X_GAP - 1e-6

    def test_labels_share_x_and_never_overlap_vertically(self):
        dims = self._diameter_dims()
        xs = {round(d.label.position[0], 3) for d in dims}
        assert len(xs) == 1, "ladder rungs must be left-aligned"
        ys = sorted(d.label.position[1] for d in dims)
        for a, b in zip(ys, ys[1:]):
            assert b - a >= _LADDER_PITCH - 1e-6

    def test_leader_reaches_label(self):
        for d in self._diameter_dims():
            assert d.lines, "ladder callout needs a leader polyline"
            end_pts = [p for seg in d.lines for p in seg]
            # some leader point must land at the rung y next to the label
            lx, ly = d.label.position
            assert any(abs(p[1] - ly) < 3.0 and p[0] <= lx for p in end_pts)
