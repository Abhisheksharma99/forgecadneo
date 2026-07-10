"""tests/test_drawing_projector.py — P1.1 / P1.2 / P1.3 projector tests.

Run from cad-backend/:
    conda run -n forgecad python -m pytest tests/test_drawing_projector.py -v
"""
from __future__ import annotations

import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest

from app.core.drawing.types import CircleRecord, PartProjection, ViewName, ViewProjection
from app.core.drawing.projector import project_view, project_part, load_solid_from_stl


# ---------------------------------------------------------------------------
# Geometry builders (imported lazily to avoid top-level OCC import errors)
# ---------------------------------------------------------------------------

def _make_box():
    """100 × 50 × 20 plain box (X × Y × Z)."""
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox
    return BRepPrimAPI_MakeBox(100.0, 50.0, 20.0).Shape()


def _make_box_with_hole():
    """100 × 50 × 20 box with a Ø16 through-hole drilled along the Y axis.

    Hole centre in the XZ plane: X=50, Z=10 (centre of the box face).
    The hole axis is (0, 1, 0) — pointing in the +Y direction.

    View reasoning
    --------------
    FRONT view (looking from -Y, projection direction (0,-1,0)):
        The hole axis (0,1,0) is anti-parallel to the projection direction →
        circles project as true circles.
        - Front rim at Y=0: VISIBLE (on the front face facing the eye).
        - Back rim at Y=50: HIDDEN (behind the front face).
        → Expect at least one CircleRecord(radius≈8, hidden=True).

    TOP view (looking from +Z, projection direction (0,0,1)):
        The hole axis (0,1,0) is perpendicular to the projection direction →
        the circles do NOT project as true circles.
        The hole interior appears as two straight tangent lines in the view.
        → Expect zero CircleRecords in the top view.
    """
    from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
    from OCC.Core.gp import gp_Ax2, gp_Dir, gp_Pnt

    box = BRepPrimAPI_MakeBox(100.0, 50.0, 20.0).Shape()
    cyl_ax = gp_Ax2(gp_Pnt(50.0, 0.0, 10.0), gp_Dir(0.0, 1.0, 0.0))
    cyl = BRepPrimAPI_MakeCylinder(cyl_ax, 8.0, 50.0).Shape()
    return BRepAlgoAPI_Cut(box, cyl).Shape()


def _make_cylinder():
    """Cylinder with radius=20, height=50, axis along Z, base at origin."""
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
    return BRepPrimAPI_MakeCylinder(20.0, 50.0).Shape()


def _export_stl(shape) -> str:
    """Mesh and write *shape* to a temporary STL file. Returns the path."""
    from OCC.Core.BRepMesh import BRepMesh_IncrementalMesh
    from OCC.Core.StlAPI import StlAPI_Writer

    BRepMesh_IncrementalMesh(shape, 0.1).Perform()
    path = tempfile.mktemp(suffix=".stl")
    writer = StlAPI_Writer()
    writer.Write(shape, path)
    return path


# ---------------------------------------------------------------------------
# P1.1 — BREP projection tests
# ---------------------------------------------------------------------------

class TestBoxFrontView:
    """Box 100×50×20 → FRONT view should show exactly the 4 outline edges."""

    def test_visible_polyline_count(self):
        vp = project_view(_make_box(), ViewName.FRONT, "brep")
        # 4 outline edges of the front-face rectangle
        assert len(vp.visible) == 4, (
            f"Expected 4 visible polylines, got {len(vp.visible)}"
        )

    def test_hidden_edges_are_back_face(self):
        """A solid box has 4 hidden edges (the back face at Y=50, coincident
        in 2D with the visible front face edges).  OCC HLR correctly returns
        them as hidden.  We assert count == 4, not 0.
        """
        vp = project_view(_make_box(), ViewName.FRONT, "brep")
        # Back face (Y=50) projects to the same 2D positions as the front
        # face → 4 hidden polylines (one per back-face edge).
        assert len(vp.hidden) == 4, (
            f"Expected 4 hidden polylines (back face), got {len(vp.hidden)}"
        )

    def test_bbox_width_100(self):
        vp = project_view(_make_box(), ViewName.FRONT, "brep")
        assert abs(vp.width - 100.0) < 0.5, f"Expected width≈100, got {vp.width}"

    def test_bbox_height_20(self):
        vp = project_view(_make_box(), ViewName.FRONT, "brep")
        assert abs(vp.height - 20.0) < 0.5, f"Expected height≈20, got {vp.height}"

    def test_no_circles(self):
        vp = project_view(_make_box(), ViewName.FRONT, "brep")
        assert vp.circles == []


class TestBoxWithHole:
    """Box with Ø16 through-hole drilled along Y axis."""

    def _front_view(self):
        return project_view(_make_box_with_hole(), ViewName.FRONT, "brep")

    def _top_view(self):
        return project_view(_make_box_with_hole(), ViewName.TOP, "brep")

    def test_front_has_hidden_circle_record(self):
        """A CircleRecord with hidden=True and radius≈8 must appear in FRONT."""
        vp = self._front_view()
        hidden_circles = [c for c in vp.circles if c.hidden]
        assert hidden_circles, "No hidden circles found in FRONT view"
        radii = [c.radius for c in hidden_circles]
        assert any(abs(r - 8.0) < 0.5 for r in radii), (
            f"No hidden circle with radius≈8 found; got radii: {radii}"
        )

    def test_front_has_visible_circle_record(self):
        """The front rim circle (Y=0 face) must also appear as visible."""
        vp = self._front_view()
        visible_circles = [c for c in vp.circles if not c.hidden]
        assert visible_circles, "No visible circles found in FRONT view"
        radii = [c.radius for c in visible_circles]
        assert any(abs(r - 8.0) < 0.5 for r in radii), (
            f"No visible circle with radius≈8 found; got radii: {radii}"
        )

    def test_front_hidden_circle_is_full(self):
        vp = self._front_view()
        hidden_circles = [c for c in vp.circles if c.hidden and abs(c.radius - 8.0) < 0.5]
        assert any(c.is_full_circle for c in hidden_circles), (
            "Expected a full hidden circle (radius≈8) in FRONT view"
        )

    def test_top_view_no_circle_records(self):
        """Hole axis (0,1,0) ⊥ TOP projection direction (0,0,1) → no circles."""
        vp = self._top_view()
        assert vp.circles == [], (
            f"TOP view should have no circle records for a Y-axis hole; "
            f"got {vp.circles}"
        )

    def test_front_has_hidden_polylines(self):
        """The hole interior edges on the back face must appear as hidden polylines."""
        vp = self._front_view()
        assert len(vp.hidden) > 0, "Expected hidden polylines in FRONT view with hole"


class TestCylinder:
    """Cylinder r=20, h=50 (axis along Z)."""

    def _front_view(self):
        return project_view(_make_cylinder(), ViewName.FRONT, "brep")

    def _top_view(self):
        return project_view(_make_cylinder(), ViewName.TOP, "brep")

    def test_front_bbox_width(self):
        """Silhouette from X=-20 to X=20 → width=40."""
        vp = self._front_view()
        assert abs(vp.width - 40.0) < 1.0, (
            f"Expected FRONT width≈40, got {vp.width}"
        )

    def test_front_bbox_height(self):
        """Cylinder height = 50."""
        vp = self._front_view()
        assert abs(vp.height - 50.0) < 1.0, (
            f"Expected FRONT height≈50, got {vp.height}"
        )

    def test_front_has_visible_polylines(self):
        """VCompound + OutLineVCompound must both contribute (silhouette test)."""
        vp = self._front_view()
        assert len(vp.visible) > 0, "Expected visible polylines for cylinder FRONT"

    def test_top_view_visible_circle_radius(self):
        """TOP view: cylinder axis (0,0,1) ‖ projection (0,0,1) → circle r≈20."""
        vp = self._top_view()
        visible_circles = [c for c in vp.circles if not c.hidden]
        assert visible_circles, "No visible circles found in TOP view"
        radii = [c.radius for c in visible_circles]
        assert any(abs(r - 20.0) < 0.5 for r in radii), (
            f"Expected visible circle r≈20 in TOP view; got radii: {radii}"
        )

    def test_top_view_circle_is_full(self):
        vp = self._top_view()
        visible_circles = [
            c for c in vp.circles if not c.hidden and abs(c.radius - 20.0) < 0.5
        ]
        assert visible_circles and visible_circles[0].is_full_circle


# ---------------------------------------------------------------------------
# P1.2 — Mesh path tests
# ---------------------------------------------------------------------------

class TestMeshPath:
    """load_solid_from_stl → project_part bbox matches BREP path."""

    def _brep_shape(self):
        return _make_box_with_hole()

    def test_mesh_front_bbox_matches_brep(self):
        """Mesh-sourced front-view bbox must be within 0.5 mm of BREP bbox."""
        brep_shape = self._brep_shape()
        brep_vp = project_view(brep_shape, ViewName.FRONT, "brep")

        stl_path = _export_stl(brep_shape)
        try:
            mesh_shape = load_solid_from_stl(stl_path)
            # Use 'mesh' source_kind for the mesh path
            part = project_part(mesh_shape, [ViewName.FRONT], source_kind="mesh")
            mesh_vp = part.get(ViewName.FRONT)
            assert mesh_vp is not None, "project_part did not return FRONT view"

            assert abs(mesh_vp.width - brep_vp.width) < 0.5, (
                f"Mesh FRONT width {mesh_vp.width:.2f} differs from "
                f"BREP {brep_vp.width:.2f} by more than 0.5 mm"
            )
            assert abs(mesh_vp.height - brep_vp.height) < 0.5, (
                f"Mesh FRONT height {mesh_vp.height:.2f} differs from "
                f"BREP {brep_vp.height:.2f} by more than 0.5 mm"
            )
        finally:
            if os.path.exists(stl_path):
                os.unlink(stl_path)


# ---------------------------------------------------------------------------
# P1.3 — project_part tests
# ---------------------------------------------------------------------------

class TestProjectPart:
    """project_part returns all 4 default views + correct 3-D bbox."""

    def _part(self):
        return project_part(_make_box(), source_kind="brep")

    def test_returns_four_views(self):
        part = self._part()
        assert len(part.views) == 4

    def test_all_default_view_names_present(self):
        part = self._part()
        names = {v.view for v in part.views}
        assert names == {ViewName.FRONT, ViewName.TOP, ViewName.RIGHT, ViewName.ISO}

    def test_get_front_view(self):
        part = self._part()
        vp = part.get(ViewName.FRONT)
        assert vp is not None
        assert vp.view == ViewName.FRONT

    def test_bbox3d_x_extent(self):
        """Box is 100 wide in X."""
        part = self._part()
        xmin, ymin, zmin, xmax, ymax, zmax = part.bbox3d
        assert abs((xmax - xmin) - 100.0) < 0.5

    def test_bbox3d_y_extent(self):
        """Box is 50 deep in Y."""
        part = self._part()
        xmin, ymin, zmin, xmax, ymax, zmax = part.bbox3d
        assert abs((ymax - ymin) - 50.0) < 0.5

    def test_bbox3d_z_extent(self):
        """Box is 20 tall in Z."""
        part = self._part()
        xmin, ymin, zmin, xmax, ymax, zmax = part.bbox3d
        assert abs((zmax - zmin) - 20.0) < 0.5

    def test_source_kind_propagated(self):
        part = self._part()
        assert part.source_kind == "brep"
        for vp in part.views:
            assert vp.source_kind == "brep"


# ---------------------------------------------------------------------------
# QUAL.2 — mesh chaining, edge filtering, circle fitting
# ---------------------------------------------------------------------------

from app.core.drawing.types import Polyline2D  # noqa: E402
from app.core.drawing.projector import (  # noqa: E402
    _chain_polylines,
    _fit_circles_from_polylines,
)


def _regular_polygon(cx: float, cy: float, r: float, n: int) -> list:
    pts = [
        (cx + r * math.cos(2 * math.pi * i / n),
         cy + r * math.sin(2 * math.pi * i / n))
        for i in range(n)
    ]
    pts.append(pts[0])
    return pts


def _rounded_square(c: float = 8.0, r: float = 5.0, per_arc: int = 7) -> list:
    """CCW rounded square: corner arc centers at (±c, ±c), corner radius r."""
    corners = [(c, c, 0.0), (-c, c, 90.0), (-c, -c, 180.0), (c, -c, 270.0)]
    pts = []
    for cx, cy, a0 in corners:
        for i in range(per_arc):
            a = math.radians(a0 + 90.0 * i / (per_arc - 1))
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    pts.append(pts[0])
    return pts


class TestChainPolylines:
    """QUAL.2: HLR emits 2-point segments; chaining rebuilds loops."""

    def test_square_segments_chain_into_closed_loop(self):
        corners = [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0)]
        segs = [
            Polyline2D(points=[corners[i], corners[(i + 1) % 4]])
            for i in range(4)
        ]
        # Mixed direction must not prevent chaining
        segs[2] = Polyline2D(points=list(reversed(segs[2].points)))
        chained = _chain_polylines(segs)
        assert len(chained) == 1
        assert chained[0].is_closed
        assert len(chained[0].points) == 5

    def test_open_chain_stays_open(self):
        segs = [
            Polyline2D(points=[(0.0, 0.0), (5.0, 0.0)]),
            Polyline2D(points=[(5.0, 0.0), (10.0, 0.0)]),
        ]
        chained = _chain_polylines(segs)
        assert len(chained) == 1
        assert not chained[0].is_closed
        assert len(chained[0].points) == 3

    def test_junction_never_merges_all_three(self):
        # T-junction at (5,0): three ends meet; the first chain to arrive
        # stops there, so at least two chains remain.
        segs = [
            Polyline2D(points=[(0.0, 0.0), (5.0, 0.0)]),
            Polyline2D(points=[(5.0, 0.0), (10.0, 0.0)]),
            Polyline2D(points=[(5.0, 0.0), (5.0, 5.0)]),
        ]
        chained = _chain_polylines(segs)
        assert len(chained) == 2


class TestCircleFitting:
    """QUAL.2 FIX 4: Kasa fit on closed chains, with degeneracy gates."""

    def test_16gon_fits_exact_circle(self):
        pl = Polyline2D(points=_regular_polygon(50.0, 25.0, 8.0, 16))
        recs = _fit_circles_from_polylines([pl], [])
        assert len(recs) == 1
        assert abs(recs[0].radius - 8.0) < 0.05
        assert math.hypot(recs[0].center[0] - 50.0, recs[0].center[1] - 25.0) < 0.05
        assert recs[0].is_full_circle
        assert not recs[0].hidden

    def test_hidden_flag_propagates(self):
        pl = Polyline2D(points=_regular_polygon(0.0, 0.0, 4.0, 16))
        recs = _fit_circles_from_polylines([], [pl])
        assert len(recs) == 1
        assert recs[0].hidden

    def test_rounded_square_rejected(self):
        pl = Polyline2D(points=_rounded_square())
        assert _fit_circles_from_polylines([pl], []) == []

    def test_open_arc_rejected(self):
        # 300° arc: 14 points, NOT closed — must not become a full circle
        pts = [
            (10.0 + 4.0 * math.cos(math.radians(a)),
             10.0 + 4.0 * math.sin(math.radians(a)))
            for a in range(0, 301, 25)
        ]
        assert _fit_circles_from_polylines([Polyline2D(points=pts)], []) == []

    def test_degenerate_doubled_back_chain_rejected(self):
        # A→B→A along a near-line closes exactly; Kasa would fit a huge circle
        # whose 1.5%-of-radius tolerance swallows the error.  The angular
        # coverage gate must reject it.
        fwd = [(float(x), 0.0) for x in range(9)]
        back = [(float(x), 0.02) for x in reversed(range(1, 8))]
        pts = fwd + back
        pts.append(pts[0])
        assert _fit_circles_from_polylines([Polyline2D(points=pts)], []) == []


class TestMeshCircleFitIntegration:
    """STL → mesh path must produce Ø records and filtered (non-smeared) views."""

    def _box_with_z_hole(self):
        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
        from OCC.Core.gp import gp_Ax2, gp_Dir, gp_Pnt

        box = BRepPrimAPI_MakeBox(100.0, 50.0, 20.0).Shape()
        cyl_ax = gp_Ax2(gp_Pnt(50.0, 25.0, -1.0), gp_Dir(0.0, 0.0, 1.0))
        cyl = BRepPrimAPI_MakeCylinder(cyl_ax, 8.0, 22.0).Shape()
        return BRepAlgoAPI_Cut(box, cyl).Shape()

    @pytest.fixture(scope="class")
    def mesh_shape(self):
        stl_path = _export_stl(self._box_with_z_hole())
        try:
            yield load_solid_from_stl(stl_path)
        finally:
            if os.path.exists(stl_path):
                os.unlink(stl_path)

    def test_top_view_gets_fitted_circle(self, mesh_shape):
        vp = project_view(mesh_shape, ViewName.TOP, source_kind="mesh")
        full = [c for c in vp.circles if c.is_full_circle]
        assert len(full) >= 1
        best = min(full, key=lambda c: abs(c.radius - 8.0))
        assert abs(best.radius - 8.0) < 0.05
        assert math.hypot(best.center[0] - 50.0, best.center[1] - 25.0) < 0.05

    def test_top_view_polylines_are_chained(self, mesh_shape):
        vp = project_view(mesh_shape, ViewName.TOP, source_kind="mesh")
        # box outline + hole loop (visible), not hundreds of 2-pt segments
        assert len(vp.visible) <= 10

    def test_front_view_facet_smear_filtered(self, mesh_shape):
        vp = project_view(mesh_shape, ViewName.FRONT, source_kind="mesh")
        # Unfiltered tessellation emits one hidden edge per cylinder facet
        # (dozens); after feature/silhouette filtering + chaining only the
        # hole silhouettes and boundary lines remain.
        assert 1 <= len(vp.hidden) <= 40
        assert len(vp.visible) <= 10

    def test_front_view_no_bogus_circles(self, mesh_shape):
        vp = project_view(mesh_shape, ViewName.FRONT, source_kind="mesh")
        # Hole axis ⊥ FRONT view direction: nothing projects as a circle.
        assert vp.circles == []
