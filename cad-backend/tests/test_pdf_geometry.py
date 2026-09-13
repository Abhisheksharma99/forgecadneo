"""
Tests for exact 2D geometry recovery from CAD-exported PDF drawings.

Covers the pure-geometry helpers (loop tracing, circle fitting, simplification,
scale recovery) plus end-to-end extraction from synthetic drawing PDFs whose
true dimensions are known by construction.

Run with:
    conda run -n forgecad python -m pytest tests/test_pdf_geometry.py -q
"""

import math

import pytest

from app.ai.pdf_geometry import (
    Circle,
    _as_circle,
    _axis_aligned_fraction,
    _detect_scale,
    _dimension_values,
    _merge_concentric,
    _prune_dangling,
    _simplify,
    _trace_loop,
    extract_sheet_geometry,
    format_geometry_context,
)


# ---------------------------------------------------------------------------
# Synthetic drawing PDF: geometry at a chosen scale, with a title block
# ---------------------------------------------------------------------------

def _pdf(path: str, page_streams: list[str], size=(612, 792)) -> None:
    """Write a multi-page PDF from raw content streams."""
    n = len(page_streams)
    page_ids = [4 + 2 * i for i in range(n)]
    kids = " ".join(f"{p} 0 R" for p in page_ids)
    objs = [
        b"1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n",
        f"2 0 obj\n<</Type /Pages /Kids [{kids}] /Count {n}>>\nendobj\n".encode(),
        b"3 0 obj\n<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>\nendobj\n",
    ]
    for i, stream in enumerate(page_streams):
        pid, cid = page_ids[i], page_ids[i] + 1
        data = stream.encode()
        objs.append(
            f"{pid} 0 obj\n<</Type /Page /Parent 2 0 R "
            f"/MediaBox [0 0 {size[0]} {size[1]}] "
            f"/Resources <</Font <</F1 3 0 R>>>> /Contents {cid} 0 R>>\nendobj\n".encode()
        )
        objs.append(
            f"{cid} 0 obj\n<</Length {len(data)}>>\nstream\n".encode()
            + data
            + b"\nendstream\nendobj\n"
        )

    out = b"%PDF-1.4\n"
    offsets = []
    for o in objs:
        offsets.append(len(out))
        out += o
    xref_at = len(out)
    xref = f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n"
    for off in offsets:
        xref += f"{off:010d} 00000 n \n"
    trailer = (
        f"trailer\n<</Size {len(objs) + 1} /Root 1 0 R>>\nstartxref\n{xref_at}\n%%EOF\n"
    )
    with open(path, "wb") as f:
        f.write(out + xref.encode() + trailer.encode())


def _rect_path(x, y, w, h) -> str:
    return f"{x} {y} m {x + w} {y} l {x + w} {y + h} l {x} {y + h} l {x} {y} l S\n"


def _circle_path(cx, cy, r, segs=48) -> str:
    pts = [
        (cx + r * math.cos(2 * math.pi * i / segs), cy + r * math.sin(2 * math.pi * i / segs))
        for i in range(segs + 1)
    ]
    body = f"{pts[0][0]:.4f} {pts[0][1]:.4f} m "
    body += " ".join(f"{x:.4f} {y:.4f} l" for x, y in pts[1:])
    return body + " S\n"


# A plate 4.000 x 2.000 drawn at 100 pts per inch, with two holes and a pocket.
SCALE = 100.0
ORIGIN = (80, 400)  # PDF bottom-left of the view


def _plate_stream(with_holes=True, with_pocket=True, text="4.000 2.000 DIMENSIONS ARE IN INCHES") -> str:
    ox, oy = ORIGIN
    s = f"BT /F1 10 Tf 80 300 Td ({text}) Tj ET\n"
    s += _rect_path(ox, oy, 4.0 * SCALE, 2.0 * SCALE)
    if with_holes:
        s += _circle_path(ox + 0.5 * SCALE, oy + 1.5 * SCALE, 0.125 * SCALE)
        s += _circle_path(ox + 3.5 * SCALE, oy + 1.5 * SCALE, 0.125 * SCALE)
    if with_pocket:
        s += _rect_path(ox + 1.0 * SCALE, oy + 0.5 * SCALE, 2.0 * SCALE, 1.0 * SCALE)
    # A dimension line with witness lines — open geometry that must be pruned
    s += f"{ox} {oy - 30} m {ox + 4.0 * SCALE} {oy - 30} l S\n"
    s += f"{ox} {oy} m {ox} {oy - 40} l S\n"
    s += f"{ox + 4.0 * SCALE} {oy} m {ox + 4.0 * SCALE} {oy - 40} l S\n"
    return s


# ---------------------------------------------------------------------------
# Unit tests for the geometry helpers
# ---------------------------------------------------------------------------

class TestPruneDangling:
    def test_open_chain_is_removed_entirely(self):
        adj = {}
        for a, b in [((0, 0), (1, 0)), ((1, 0), (2, 0)), ((2, 0), (3, 0))]:
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
        assert _prune_dangling(adj) == {}

    def test_closed_loop_survives(self):
        square = [(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)]
        adj = {}
        for a, b in zip(square, square[1:]):
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
        assert len(_prune_dangling(adj)) == 4

    def test_leader_attached_to_loop_is_stripped(self):
        square = [(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)]
        adj = {}
        edges = list(zip(square, square[1:])) + [((1, 1), (5, 5)), ((5, 5), (9, 9))]
        for a, b in edges:
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
        pruned = _prune_dangling(adj)
        assert len(pruned) == 4
        assert (5, 5) not in pruned and (9, 9) not in pruned


class TestTraceLoop:
    def test_square_traced_in_order(self):
        square = [(0, 0), (2, 0), (2, 2), (0, 2)]
        adj = {}
        ring = square + [square[0]]
        for a, b in zip(ring, ring[1:]):
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
        pts = _trace_loop(list(adj), adj)
        assert len(pts) == 4
        # Consecutive points must be adjacent in the graph, i.e. a real walk
        keys = [(round(x / 0.35), round(y / 0.35)) for x, y in pts]
        for a, b in zip(keys, keys[1:]):
            assert b in adj[a]

    def test_junction_prefers_straight_continuation(self):
        """At a T-junction the walk carries straight on instead of turning off."""
        adj = {}
        # Straight run along y=0 with a spur going up at x=1
        for a, b in [((0, 0), (1, 0)), ((1, 0), (2, 0)), ((1, 0), (1, 1))]:
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
        pts = _trace_loop(list(adj), adj)
        keys = [(round(x / 0.35), round(y / 0.35)) for x, y in pts]
        # Starting at (0,0), the step after (1,0) must be (2,0), not the spur
        i = keys.index((1, 0))
        assert keys[i + 1] == (2, 0)


class TestAsCircle:
    def test_circle_recognised(self):
        pts = [
            (5 + 2 * math.cos(t / 24 * 2 * math.pi), 7 + 2 * math.sin(t / 24 * 2 * math.pi))
            for t in range(24)
        ]
        got = _as_circle(pts)
        assert got is not None
        cx, cy, d = got
        assert cx == pytest.approx(5, abs=1e-6)
        assert cy == pytest.approx(7, abs=1e-6)
        assert d == pytest.approx(4, abs=1e-6)

    def test_square_is_not_a_circle(self):
        square = [(0, 0), (1, 0), (2, 0), (2, 1), (2, 2), (1, 2), (0, 2), (0, 1)]
        assert _as_circle(square) is None

    def test_ellipse_is_not_a_circle(self):
        pts = [
            (4 * math.cos(t / 24 * 2 * math.pi), 1 * math.sin(t / 24 * 2 * math.pi))
            for t in range(24)
        ]
        assert _as_circle(pts) is None


class TestSimplify:
    def test_collinear_points_dropped(self):
        pts = [(0, 0), (1, 0), (2, 0), (3, 0), (4, 0)]
        assert _simplify(pts, 0.01) == [(0, 0), (4, 0)]

    def test_corner_preserved(self):
        pts = [(0, 0), (1, 0), (2, 0), (2, 1), (2, 2)]
        out = _simplify(pts, 0.01)
        assert (2, 0) in out and out[0] == (0, 0) and out[-1] == (2, 2)

    def test_long_polyline_does_not_recurse(self):
        """A flattened bezier can be thousands of points; simplification is iterative."""
        pts = [(i * 0.001, math.sin(i * 0.001)) for i in range(20000)]
        out = _simplify(pts, 0.01)
        assert 2 <= len(out) < len(pts)


class TestScaleRecovery:
    def test_dimension_values_parsed(self):
        vals = _dimension_values("4.000 x 1.900 R.313 7X 10-32 SHEET 3 OF 3")
        assert 4.0 in vals and 1.9 in vals and 0.313 in vals

    def test_scale_from_matching_pair(self):
        # A 4.000 x 1.900 view plotted at 108 pts/inch
        got = _detect_scale(432.0, 205.2, [4.0, 1.9, 0.313, 0.15])
        assert got is not None
        scale, basis = got
        assert scale == pytest.approx(108.0, rel=1e-3)
        assert "4" in basis and "1.9" in basis

    def test_no_matching_pair_returns_none(self):
        assert _detect_scale(432.0, 205.2, [7.0, 3.0]) is None

    def test_largest_matching_pair_wins(self):
        """A small feature with the same aspect ratio must not set the scale."""
        got = _detect_scale(400.0, 200.0, [4.0, 2.0, 0.4, 0.2])
        assert got is not None
        assert got[0] == pytest.approx(100.0, rel=1e-3)


class TestAxisAlignedFraction:
    def test_rectangle_is_fully_aligned(self):
        assert _axis_aligned_fraction([(0, 0), (4, 0), (4, 2), (0, 2), (0, 0)]) == 1.0

    def test_diagonal_is_not_aligned(self):
        assert _axis_aligned_fraction([(0, 0), (3, 3), (6, 0)]) == 0.0


class TestMergeConcentric:
    def test_tapped_hole_circles_merge(self):
        merged = _merge_concentric([Circle(1.0, 1.0, 0.16), Circle(1.002, 0.999, 0.205)])
        assert len(merged) == 1
        assert sorted(merged[0].diameters) == pytest.approx([0.16, 0.205])
        assert merged[0].diameter == pytest.approx(0.16)

    def test_distinct_holes_stay_separate(self):
        merged = _merge_concentric([Circle(1.0, 1.0, 0.16), Circle(3.0, 1.0, 0.16)])
        assert len(merged) == 2


# ---------------------------------------------------------------------------
# End-to-end extraction against synthetic drawings of known size
# ---------------------------------------------------------------------------

class TestExtractSheetGeometry:
    def test_outline_scale_and_units(self, tmp_path):
        path = str(tmp_path / "plate.pdf")
        _pdf(path, [_plate_stream()])
        sheet = extract_sheet_geometry(path)[0]

        assert sheet.units == "inch"
        assert sheet.resolved
        assert sheet.scale_pts_per_unit == pytest.approx(SCALE, rel=0.01)
        assert sheet.outline.width == pytest.approx(4.0, abs=0.01)
        assert sheet.outline.height == pytest.approx(2.0, abs=0.01)

    def test_holes_found_at_true_positions(self, tmp_path):
        path = str(tmp_path / "holes.pdf")
        _pdf(path, [_plate_stream(with_pocket=False)])
        sheet = extract_sheet_geometry(path)[0]

        assert len(sheet.circles) == 2
        for c in sheet.circles:
            assert c.diameter == pytest.approx(0.25, abs=0.02)
        xs = sorted(c.cx for c in sheet.circles)
        assert xs[0] == pytest.approx(0.5, abs=0.02)
        assert xs[1] == pytest.approx(3.5, abs=0.02)
        # Y is measured downwards from the view's top edge: 2.000 - 1.500
        for c in sheet.circles:
            assert c.cy == pytest.approx(0.5, abs=0.02)

    def test_pocket_profile_recovered(self, tmp_path):
        path = str(tmp_path / "pocket.pdf")
        _pdf(path, [_plate_stream(with_holes=False)])
        sheet = extract_sheet_geometry(path)[0]

        assert len(sheet.profiles) == 1
        p = sheet.profiles[0]
        assert p.width == pytest.approx(2.0, abs=0.02)
        assert p.height == pytest.approx(1.0, abs=0.02)
        assert p.x == pytest.approx(1.0, abs=0.02)
        # Pocket top edge sits 2.000 - 1.500 = 0.500 below the view's top
        assert p.y == pytest.approx(0.5, abs=0.02)

    def test_dimension_lines_do_not_become_features(self, tmp_path):
        """The witness/dimension lines in the stream are open and must be pruned."""
        path = str(tmp_path / "dims.pdf")
        _pdf(path, [_plate_stream(with_holes=False, with_pocket=False)])
        sheet = extract_sheet_geometry(path)[0]
        assert sheet.profiles == []
        assert sheet.circles == []
        assert sheet.outline is not None

    def test_multi_sheet_extraction(self, tmp_path):
        path = str(tmp_path / "set.pdf")
        _pdf(path, [
            _plate_stream(with_holes=False, with_pocket=False),
            _plate_stream(with_pocket=False),
            _plate_stream(),
        ])
        sheets = extract_sheet_geometry(path)
        assert len(sheets) == 3
        assert [len(s.circles) for s in sheets] == [0, 2, 2]
        assert [len(s.profiles) for s in sheets] == [0, 0, 1]

    def test_unresolvable_scale_leaves_sheet_unresolved(self, tmp_path):
        """Without dimension text matching the view, no scale is invented."""
        path = str(tmp_path / "noscale.pdf")
        _pdf(path, [_plate_stream(text="TITLE BLOCK ONLY")])
        sheet = extract_sheet_geometry(path)[0]
        assert not sheet.resolved

    def test_missing_file_returns_empty(self, tmp_path):
        assert extract_sheet_geometry(str(tmp_path / "nope.pdf")) == []


class TestFormatGeometryContext:
    def test_context_carries_coordinates(self, tmp_path):
        path = str(tmp_path / "ctx.pdf")
        _pdf(path, [_plate_stream()])
        ctx = format_geometry_context(extract_sheet_geometry(path))

        assert ctx is not None
        assert "[PDF Exact Geometry]" in ctx
        assert "inch" in ctx
        assert "Circles in main view (2)" in ctx
        assert "Closed profile 1" in ctx

    def test_unresolved_sheets_are_omitted(self, tmp_path):
        path = str(tmp_path / "ctx2.pdf")
        _pdf(path, [_plate_stream(text="NO DIMENSIONS")])
        assert format_geometry_context(extract_sheet_geometry(path)) is None

    def test_profile_points_capped(self, tmp_path):
        path = str(tmp_path / "ctx3.pdf")
        _pdf(path, [_plate_stream()])
        sheets = extract_sheet_geometry(path)
        ctx = format_geometry_context(sheets, max_profile_points=4)
        # Each profile line lists at most the cap
        for line in ctx.splitlines():
            if line.strip().startswith("["):
                assert line.count("[") <= 4

    def test_empty_input(self):
        assert format_geometry_context([]) is None


# ---------------------------------------------------------------------------
# Sheet-set classification — progressive ops vs genuinely separate parts
# ---------------------------------------------------------------------------

class _Outline:
    def __init__(self, w, h):
        self.width, self.height = w, h


class _Sheet:
    def __init__(self, w=None, h=None, resolved=True):
        self.outline = _Outline(w, h) if w is not None else None
        self.scale_pts_per_unit = 100.0 if resolved else None

    @property
    def resolved(self):
        return self.scale_pts_per_unit is not None


class TestClassifySheetSet:
    def test_same_envelope_is_one_part_in_stages(self):
        """Three sheets agreeing on the outline are one part being machined."""
        from app.ai.pdf_geometry import classify_sheet_set

        sheets = [_Sheet(101.6, 48.26) for _ in range(3)]
        assert classify_sheet_set(sheets) == "progressive"

    def test_plot_tolerance_does_not_split_a_part(self):
        from app.ai.pdf_geometry import classify_sheet_set

        sheets = [_Sheet(101.6, 48.26), _Sheet(101.55, 48.30), _Sheet(101.62, 48.24)]
        assert classify_sheet_set(sheets) == "progressive"

    def test_different_envelopes_are_separate_parts(self):
        from app.ai.pdf_geometry import classify_sheet_set

        sheets = [_Sheet(101.6, 48.26), _Sheet(30.0, 30.0), _Sheet(75.0, 12.0)]
        assert classify_sheet_set(sheets) == "multi-part"

    def test_single_sheet(self):
        from app.ai.pdf_geometry import classify_sheet_set

        assert classify_sheet_set([_Sheet(50.0, 50.0)]) == "single"

    def test_unresolved_sheets_are_not_guessed_at(self):
        from app.ai.pdf_geometry import classify_sheet_set

        assert classify_sheet_set([_Sheet(resolved=False), _Sheet(resolved=False)]) == "unknown"
        assert classify_sheet_set([]) == "unknown"

    def test_real_titan_set_is_progressive(self, tmp_path):
        """The three-sheet set that produced the broken assembly."""
        from app.ai.pdf_geometry import classify_sheet_set, extract_sheet_geometry

        path = str(tmp_path / "prog.pdf")
        # Same outline on every sheet, extra features on later ones.
        _pdf(path, [
            _plate_stream(with_holes=False, with_pocket=False),
            _plate_stream(with_pocket=False),
            _plate_stream(),
        ])
        assert classify_sheet_set(extract_sheet_geometry(path)) == "progressive"
