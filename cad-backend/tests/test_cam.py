"""
Tests for the CAM subsystem: feeds and speeds, toolpath planning, post-processing.

The arithmetic here drives a spindle, so the checks are against numbers a
machinist would recognise rather than against whatever the code happens to
produce: RPM from surface speed, synchronised tap feed from pitch, drill depth
compensated for the point angle, spot depth that opens to the hole diameter.

Tests needing polygon offsetting are skipped when the FreeCAD environment is
absent, so the suite still runs on a machine without it.

Run with:
    conda run -n forgecad python -m pytest tests/test_cam.py -q
"""

import math
from dataclasses import dataclass
from typing import Optional

import pytest

from app.cam.feeds import (
    MATERIAL_FACTORS,
    compute_cutting_data,
    material_factor,
    peck_depth,
)
from app.cam.post import (
    GrblPost,
    Move,
    Operation,
    Program,
    get_post,
)
from app.cam.toolpaths import (
    CamError,
    ContourFeature,
    HoleFeature,
    JobSpec,
    PocketFeature,
    depth_passes,
    features_from_sheet,
    min_corner_radius,
    offsetting_available,
    plan_job,
    select_drill,
    select_endmill,
    select_tap,
)

needs_freecad = pytest.mark.skipif(
    not offsetting_available(), reason="FreeCAD environment not available"
)

INCH = 25.4


@dataclass
class Tool:
    """Stand-in for a CamTool row."""
    tool_number: int
    name: str
    tool_type: str
    diameter_mm: float
    flutes: int = 2
    corner_radius_mm: float = 0.0
    point_angle_deg: Optional[float] = None
    thread_pitch_mm: Optional[float] = None
    material: str = "carbide"
    surface_speed_m_min: Optional[float] = None
    feed_per_tooth_mm: Optional[float] = None
    rated_for_material: str = "aluminium"
    max_doc_mm: Optional[float] = None
    max_woc_mm: Optional[float] = None
    fixed_rpm: Optional[int] = None
    fixed_feed_mm_min: Optional[float] = None
    coolant: str = "flood"


def shop_tools():
    """A small imperial crib, enough to machine a plate part."""
    return [
        Tool(1, '1/4" 90deg spot', "spotdrill", 6.35, 2, point_angle_deg=90,
             surface_speed_m_min=120, feed_per_tooth_mm=0.05),
        Tool(2, '#21 drill', "drill", 4.039, 2, point_angle_deg=135,
             surface_speed_m_min=90, feed_per_tooth_mm=0.08),
        Tool(3, "10-32 UNF tap", "tap", 4.826, 3, thread_pitch_mm=INCH / 32),
        Tool(4, '3/8" 3FL endmill', "endmill", 9.525, 3,
             surface_speed_m_min=250, feed_per_tooth_mm=0.09, max_doc_mm=4.0),
    ]


# ---------------------------------------------------------------------------
# Feeds and speeds
# ---------------------------------------------------------------------------

class TestFeedsAndSpeeds:
    def test_rpm_from_surface_speed(self):
        """RPM = surface speed / circumference."""
        tool = Tool(1, "10mm", "endmill", 10.0, 2, surface_speed_m_min=250)
        data = compute_cutting_data(tool, "aluminium", max_rpm=100000)
        expected = 250 * 1000 / (math.pi * 10.0)
        assert data.rpm == pytest.approx(expected, rel=0.001)

    def test_feed_is_rpm_times_flutes_times_chipload(self):
        tool = Tool(1, "10mm", "endmill", 10.0, 3,
                    surface_speed_m_min=250, feed_per_tooth_mm=0.05)
        data = compute_cutting_data(tool, "aluminium", max_rpm=100000)
        assert data.feed_mm_min == pytest.approx(data.rpm * 3 * 0.05, rel=0.01)

    def test_steel_runs_slower_than_aluminium(self):
        tool = Tool(1, "10mm", "endmill", 10.0, 2, surface_speed_m_min=250)
        alu = compute_cutting_data(tool, "aluminium", max_rpm=100000)
        steel = compute_cutting_data(tool, "steel", max_rpm=100000)
        assert steel.rpm < alu.rpm
        assert steel.rpm == pytest.approx(alu.rpm * MATERIAL_FACTORS["steel"], rel=0.01)

    def test_rpm_clamped_to_machine_limit(self):
        tool = Tool(1, "1mm", "endmill", 1.0, 2, surface_speed_m_min=250)
        data = compute_cutting_data(tool, "aluminium", max_rpm=8000)
        assert data.rpm == 8000

    def test_fixed_rpm_overrides_calculation(self):
        tool = Tool(1, "10mm", "endmill", 10.0, 2,
                    surface_speed_m_min=250, fixed_rpm=3000)
        data = compute_cutting_data(tool, "aluminium")
        assert data.rpm == 3000
        assert data.source == "tool-fixed"

    def test_tap_feed_is_synchronised_to_pitch(self):
        """A tap must advance exactly one pitch per revolution or it strips."""
        tool = Tool(3, "10-32", "tap", 4.826, 3, thread_pitch_mm=INCH / 32,
                    surface_speed_m_min=30)
        data = compute_cutting_data(tool, "aluminium")
        assert data.feed_mm_min == pytest.approx(data.rpm * (INCH / 32), rel=0.01)

    def test_tap_without_pitch_is_rejected(self):
        tool = Tool(3, "mystery tap", "tap", 5.0, 3)
        with pytest.raises(ValueError, match="pitch"):
            compute_cutting_data(tool, "aluminium")

    def test_zero_diameter_is_rejected(self):
        with pytest.raises(ValueError, match="diameter"):
            compute_cutting_data(Tool(1, "bad", "endmill", 0.0), "aluminium")

    def test_plunge_is_gentler_than_lateral_feed(self):
        tool = Tool(1, "10mm", "endmill", 10.0, 2,
                    surface_speed_m_min=250, feed_per_tooth_mm=0.05)
        data = compute_cutting_data(tool, "aluminium", max_rpm=100000)
        assert data.plunge_mm_min < data.feed_mm_min

    def test_unknown_material_is_treated_conservatively(self):
        assert material_factor("unobtainium") < material_factor("aluminium")

    def test_estimated_when_tool_carries_no_rating(self):
        data = compute_cutting_data(Tool(1, "plain", "endmill", 6.0), "aluminium")
        assert data.source == "estimated"
        assert data.rpm > 0 and data.feed_mm_min > 0


class TestPeckDepth:
    def test_shallow_hole_needs_no_pecking(self):
        assert peck_depth(Tool(1, "d", "drill", 5.0), 10.0) is None

    def test_deep_hole_pecks_at_half_diameter(self):
        assert peck_depth(Tool(1, "d", "drill", 5.0), 40.0) == pytest.approx(2.5)


# ---------------------------------------------------------------------------
# Tool selection
# ---------------------------------------------------------------------------

class TestToolSelection:
    def test_drill_is_never_oversize(self):
        tools = [Tool(1, "3mm", "drill", 3.0), Tool(2, "5mm", "drill", 5.0)]
        assert select_drill(tools, 4.0).diameter_mm == 3.0

    def test_drill_picks_nearest_fit(self):
        tools = [Tool(1, "2mm", "drill", 2.0), Tool(2, "3.9mm", "drill", 3.9)]
        assert select_drill(tools, 4.0).diameter_mm == 3.9

    def test_no_drill_available(self):
        assert select_drill([Tool(1, "9mm", "drill", 9.0)], 4.0) is None

    def test_tap_must_match_pitch(self):
        tools = [
            Tool(1, "10-24", "tap", 4.826, thread_pitch_mm=INCH / 24),
            Tool(2, "10-32", "tap", 4.826, thread_pitch_mm=INCH / 32),
        ]
        assert select_tap(tools, 4.0, INCH / 32).name == "10-32"
        assert select_tap(tools, 4.0, INCH / 20) is None

    def test_endmill_respects_corner_radius(self):
        tools = [Tool(1, "3mm", "endmill", 3.0), Tool(2, "12mm", "endmill", 12.0)]
        assert select_endmill(tools, max_radius_mm=2.0).diameter_mm == 3.0
        assert select_endmill(tools, max_radius_mm=10.0).diameter_mm == 12.0

    def test_endmill_falls_back_when_nothing_fits(self):
        """Better to cut with an oversize tool and warn than to produce nothing."""
        tools = [Tool(1, "12mm", "endmill", 12.0)]
        assert select_endmill(tools, max_radius_mm=1.0) is not None

    def test_drills_are_not_offered_as_endmills(self):
        assert select_endmill([Tool(1, "6mm drill", "drill", 6.0)]) is None


# ---------------------------------------------------------------------------
# Corner radius measurement
# ---------------------------------------------------------------------------

def rounded_rect(w, h, r, seg=48, ccw=True):
    pts = []
    for cx, cy, a0 in [(w - r, h - r, 0), (r, h - r, 90), (r, r, 180), (w - r, r, 270)]:
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts if ccw else pts[::-1]


class TestMinCornerRadius:
    @pytest.mark.parametrize("r", [1.0, 2.5, 5.0, 10.0])
    @pytest.mark.parametrize("ccw", [True, False])
    def test_fillet_measured_accurately(self, r, ccw):
        got = min_corner_radius(rounded_rect(40, 20, r, ccw=ccw))
        assert got == pytest.approx(r, rel=0.02)

    def test_sharp_corners_impose_no_constraint(self):
        """Every round cutter leaves a radius in a square corner; that is
        expected and must not veto an otherwise suitable tool."""
        assert min_corner_radius([(0, 0), (40, 0), (40, 20), (0, 20)]) is None

    def test_circle_reports_its_own_radius(self):
        circ = [
            (8 * math.cos(2 * math.pi * i / 300), 8 * math.sin(2 * math.pi * i / 300))
            for i in range(300)
        ]
        assert min_corner_radius(circ) == pytest.approx(8.0, rel=0.02)

    def test_degenerate_input(self):
        assert min_corner_radius([(0, 0), (1, 1)]) is None
        assert min_corner_radius([]) is None


class TestDepthPasses:
    def test_exact_multiple(self):
        assert depth_passes(10.0, 2.5) == [-2.5, -5.0, -7.5, -10.0]

    def test_last_pass_lands_exactly_on_size(self):
        passes = depth_passes(10.0, 3.0)
        assert passes[-1] == -10.0
        assert all(p >= -10.0 for p in passes)

    def test_single_pass_when_shallow(self):
        assert depth_passes(1.0, 5.0) == [-1.0]

    def test_zero_depth(self):
        assert depth_passes(0.0, 2.0) == []


# ---------------------------------------------------------------------------
# Post-processors
# ---------------------------------------------------------------------------

def simple_program():
    op = Operation(
        name="Drill", tool_number=2, tool_name="#21", tool_diameter_mm=4.039,
        rpm=5000, coolant="flood",
    )
    op.moves = [
        Move("rapid", z=5.0),
        Move("drill", x=10.0, y=20.0, z=-9.65, retract_z=5.0, feed=300.0),
    ]
    mill = Operation(
        name="Pocket", tool_number=4, tool_name="3/8 EM", tool_diameter_mm=9.525,
        rpm=8000, coolant="flood",
    )
    mill.moves = [
        Move("rapid", z=5.0),
        Move("rapid", x=0.0, y=0.0),
        Move("feed", z=-2.0, feed=500.0),
        Move("feed", x=25.4, y=0.0, feed=1200.0),
    ]
    return Program(name="TEST", operations=[op, mill], clearance_z_mm=25.0)


class TestPosts:
    @pytest.mark.parametrize("name", ["linuxcnc", "haas", "fanuc", "mach3", "grbl"])
    def test_every_post_renders(self, name):
        text = get_post(name).render(simple_program())
        assert "M30" in text
        assert "S5000" in text and "S8000" in text

    def test_unknown_post_is_rejected(self):
        with pytest.raises(ValueError, match="Unknown post-processor"):
            get_post("siemens840d")

    def test_metric_and_imperial_modes(self):
        assert "G21" in get_post("linuxcnc", "mm").render(simple_program())
        assert "G20" in get_post("linuxcnc", "inch").render(simple_program())

    def test_inch_coordinates_are_converted(self):
        text = get_post("linuxcnc", "inch").render(simple_program())
        # The 25.4mm move must appear as 1 inch
        assert "X1.00000" in text

    def test_canned_cycle_emitted_and_cancelled(self):
        text = get_post("haas").render(simple_program())
        assert "G81" in text
        assert "G80" in text

    def test_grbl_expands_canned_cycles(self):
        """Grbl has no G81/G83/G84 — drilling must be written out longhand."""
        text = get_post("grbl").render(simple_program())
        assert "G81" not in text and "G80" not in text
        assert "G01 Z-9.6500" in text

    def test_grbl_pauses_for_manual_tool_change(self):
        text = get_post("grbl").render(simple_program())
        assert "M00" in text
        assert "M06" not in text

    def test_tool_length_offset_on_controls_that_have_it(self):
        assert "G43 H2" in get_post("haas").render(simple_program())
        assert "G43" not in get_post("grbl").render(simple_program())

    def test_tap_uses_g84(self):
        op = Operation("Tap", 3, "10-32", 4.826, 600, "flood")
        op.moves = [Move("tap", x=5.0, y=5.0, z=-9.65, retract_z=5.0, feed=476.0)]
        text = get_post("haas").render(Program(name="T", operations=[op]))
        assert "G84" in text

    def test_peck_uses_g83_with_q(self):
        op = Operation("Drill", 2, "d", 4.0, 5000, "flood")
        op.moves = [
            Move("drill", x=1.0, y=1.0, z=-30.0, retract_z=5.0, feed=200.0, peck=2.0)
        ]
        text = get_post("haas").render(Program(name="T", operations=[op]))
        assert "G83" in text and "Q" in text

    def test_coolant_off_emits_m09(self):
        op = Operation("Cut", 1, "em", 6.0, 5000, "off")
        op.moves = [Move("rapid", z=5.0)]
        text = get_post("linuxcnc").render(Program(name="T", operations=[op]))
        assert "M09" in text

    def test_bad_units_rejected(self):
        with pytest.raises(ValueError):
            GrblPost(units="furlongs")


# ---------------------------------------------------------------------------
# Job planning
# ---------------------------------------------------------------------------

class TestPlanJob:
    def test_empty_library_is_rejected(self):
        with pytest.raises(CamError, match="empty"):
            plan_job(JobSpec(), [], holes=[HoleFeature(0, 0, 4.0, 10.0)])

    def test_nothing_to_machine_is_rejected(self):
        with pytest.raises(CamError, match="No machinable features"):
            plan_job(JobSpec(), shop_tools())

    def test_hole_operations_are_ordered_spot_drill_tap(self):
        holes = [HoleFeature(10, 10, 4.066, 9.65, threaded=True, thread_pitch_mm=INCH / 32)]
        program, warnings = plan_job(JobSpec(), shop_tools(), holes=holes)
        names = [op.name for op in program.operations]
        assert names[0].startswith("Spot")
        assert names[1].startswith("Drill")
        assert names[2].startswith("Tap")

    def test_spot_depth_opens_to_hole_diameter(self):
        """Spotting deeper than the hole diameter leaves an unwanted countersink."""
        holes = [HoleFeature(10, 10, 4.0, 9.65)]
        program, _ = plan_job(JobSpec(), shop_tools(), holes=holes)
        spot = program.operations[0]
        drill_move = next(m for m in spot.moves if m.kind == "drill")
        # 90 degree included angle: depth = radius / tan(45) = radius
        assert abs(drill_move.z) == pytest.approx(2.0, abs=0.05)

    def test_drill_depth_compensates_for_the_point(self):
        holes = [HoleFeature(10, 10, 4.066, 9.65)]
        program, _ = plan_job(JobSpec(spot_drill=False), shop_tools(), holes=holes)
        move = next(m for m in program.operations[0].moves if m.kind == "drill")
        extra = (4.039 / 2) / math.tan(math.radians(67.5))
        assert abs(move.z) == pytest.approx(9.65 + extra, abs=0.01)

    def test_tap_depth_is_the_callout_exactly(self):
        holes = [HoleFeature(10, 10, 4.066, 9.65, threaded=True, thread_pitch_mm=INCH / 32)]
        program, _ = plan_job(JobSpec(spot_drill=False), shop_tools(), holes=holes)
        tap_op = next(op for op in program.operations if op.name.startswith("Tap"))
        move = next(m for m in tap_op.moves if m.kind == "tap")
        assert abs(move.z) == pytest.approx(9.65, abs=1e-6)

    def test_unmatched_hole_size_warns_and_skips(self):
        tools = [Tool(1, "20mm", "drill", 20.0)]
        with pytest.raises(CamError):
            plan_job(JobSpec(spot_drill=False), tools, holes=[HoleFeature(0, 0, 4.0, 5.0)])

    def test_missing_tap_warns_but_still_drills(self):
        tools = [t for t in shop_tools() if t.tool_type != "tap"]
        holes = [HoleFeature(10, 10, 4.066, 9.65, threaded=True, thread_pitch_mm=INCH / 32)]
        program, warnings = plan_job(JobSpec(spot_drill=False), tools, holes=holes)
        assert any("untapped" in w for w in warnings)
        assert any(op.name.startswith("Drill") for op in program.operations)

    def test_missing_spot_drill_warns(self):
        tools = [t for t in shop_tools() if t.tool_type != "spotdrill"]
        program, warnings = plan_job(
            JobSpec(), tools, holes=[HoleFeature(10, 10, 4.066, 9.65)]
        )
        assert any("spot drill" in w.lower() for w in warnings)

    def test_holes_sharing_a_drill_share_one_tool_change(self):
        holes = [HoleFeature(x * 10, 10, 4.066, 9.65) for x in range(5)]
        program, _ = plan_job(JobSpec(spot_drill=False), shop_tools(), holes=holes)
        drill_ops = [op for op in program.operations if op.name.startswith("Drill")]
        assert len(drill_ops) == 1
        assert sum(1 for m in drill_ops[0].moves if m.kind == "drill") == 5

    @needs_freecad
    def test_pocket_generates_depth_passes(self):
        pocket = PocketFeature(points=rounded_rect(60, 40, 6.0), depth_mm=12.0)
        program, warnings = plan_job(JobSpec(spot_drill=False), shop_tools(), pockets=[pocket])
        op = program.operations[0]
        assert op.tool_number == 4
        # 12mm at 4mm max depth of cut = 3 passes
        zs = {round(m.z, 3) for m in op.moves if m.kind == "feed" and m.z is not None}
        assert zs == {-4.0, -8.0, -12.0}

    @needs_freecad
    def test_pocket_stays_inside_its_boundary(self):
        """Cutter-compensated paths must sit a full radius inside the wall."""
        pocket = PocketFeature(points=rounded_rect(60, 40, 6.0), depth_mm=4.0)
        program, _ = plan_job(JobSpec(spot_drill=False), shop_tools(), pockets=[pocket])
        xs = [m.x for m in program.operations[0].moves if m.x is not None]
        ys = [m.y for m in program.operations[0].moves if m.y is not None]
        radius = 9.525 / 2
        assert min(xs) >= radius - 0.01
        assert max(xs) <= 60 - radius + 0.01
        assert min(ys) >= radius - 0.01
        assert max(ys) <= 40 - radius + 0.01

    @needs_freecad
    def test_contour_runs_outside_the_profile(self):
        contour = ContourFeature(points=rounded_rect(60, 40, 6.0), depth_mm=4.0,
                                 side="outside")
        program, _ = plan_job(JobSpec(spot_drill=False), shop_tools(), contours=[contour])
        xs = [m.x for m in program.operations[0].moves if m.x is not None]
        assert min(xs) < 0  # swung out past the part edge by the cutter radius

    @needs_freecad
    def test_pocket_too_small_for_any_cutter_warns(self):
        tiny = PocketFeature(points=rounded_rect(4, 3, 0.5), depth_mm=2.0)
        with pytest.raises(CamError):
            plan_job(JobSpec(spot_drill=False), shop_tools(), pockets=[tiny])


# ---------------------------------------------------------------------------
# Drawing geometry to machine coordinates
# ---------------------------------------------------------------------------

class _FakeCircle:
    def __init__(self, cx, cy, d):
        self.cx, self.cy, self.diameter = cx, cy, d


class _FakeProfile:
    def __init__(self, points):
        self.points = points


class _FakeSheet:
    def __init__(self, circles=(), profiles=()):
        self.circles = list(circles)
        self.profiles = list(profiles)


class TestFeaturesFromSheet:
    def test_y_is_flipped_from_drawing_to_machine(self):
        """Drawings measure Y down from the top; machines measure it up."""
        sheet = _FakeSheet(circles=[_FakeCircle(0.150, 0.150, 0.160)])
        holes, _ = features_from_sheet(
            sheet, part_height_mm=1.900 * INCH, unit_scale=INCH,
            pocket_depth_mm=12.7, hole_depth_mm=9.65,
        )
        assert holes[0].x == pytest.approx(0.150 * INCH, abs=1e-3)
        assert holes[0].y == pytest.approx((1.900 - 0.150) * INCH, abs=1e-3)

    def test_inch_drawing_scales_to_mm(self):
        sheet = _FakeSheet(circles=[_FakeCircle(1.0, 0.0, 0.25)])
        holes, _ = features_from_sheet(
            sheet, part_height_mm=50.8, unit_scale=INCH,
            pocket_depth_mm=1.0, hole_depth_mm=1.0,
        )
        assert holes[0].x == pytest.approx(25.4)
        assert holes[0].diameter_mm == pytest.approx(0.25 * INCH)

    def test_metric_drawing_passes_through(self):
        sheet = _FakeSheet(circles=[_FakeCircle(10.0, 5.0, 6.0)])
        holes, _ = features_from_sheet(
            sheet, part_height_mm=50.0, unit_scale=1.0,
            pocket_depth_mm=1.0, hole_depth_mm=1.0,
        )
        assert holes[0].x == pytest.approx(10.0)
        assert holes[0].y == pytest.approx(45.0)

    def test_threading_is_applied_when_a_pitch_is_given(self):
        sheet = _FakeSheet(circles=[_FakeCircle(1.0, 1.0, 0.16)])
        holes, _ = features_from_sheet(
            sheet, part_height_mm=50.8, unit_scale=INCH,
            pocket_depth_mm=1.0, hole_depth_mm=9.65, thread_pitch_mm=INCH / 32,
        )
        assert holes[0].threaded
        assert holes[0].thread_pitch_mm == pytest.approx(INCH / 32)

    def test_profiles_become_pockets(self):
        sheet = _FakeSheet(profiles=[_FakeProfile([(0, 0), (1, 0), (1, 1), (0, 1)])])
        _, pockets = features_from_sheet(
            sheet, part_height_mm=25.4, unit_scale=INCH,
            pocket_depth_mm=12.7, hole_depth_mm=1.0,
        )
        assert len(pockets) == 1
        assert pockets[0].depth_mm == pytest.approx(12.7)
        assert len(pockets[0].points) == 4


# ---------------------------------------------------------------------------
# API surface
# ---------------------------------------------------------------------------

class TestCamApi:
    # Class-scoped: app startup costs tens of seconds, and these tests only read
    # public or auth-rejected routes, so one client serves all of them.
    @pytest.fixture(scope="class")
    def client(self):
        from fastapi.testclient import TestClient
        from app.main import app

        with TestClient(app, raise_server_exceptions=False) as c:
            yield c

    def test_capabilities_is_public_and_honest(self, client):
        r = client.get("/api/cam/capabilities")
        assert r.status_code == 200
        body = r.json()
        assert set(body["posts"]) == {"linuxcnc", "mach3", "haas", "fanuc", "grbl"}
        assert "endmill" in body["tool_types"] and "tap" in body["tool_types"]
        assert "aluminium" in body["materials"]
        # When offsetting is unavailable the reason must say so, not stay silent
        assert body["toolpaths_available"] == offsetting_available()
        if not body["toolpaths_available"]:
            assert body["reason"]

    def test_libraries_require_auth(self, client):
        assert client.get("/api/cam/libraries").status_code in (401, 403)

    def test_jobs_require_auth(self, client):
        r = client.post("/api/cam/jobs", json={"library_id": str(__import__("uuid").uuid4())})
        assert r.status_code in (401, 403, 422)


class TestCamSchemas:
    def test_unknown_tool_type_rejected(self):
        from pydantic import ValidationError
        from app.schemas.cam import ToolCreate

        with pytest.raises(ValidationError, match="tool_type"):
            ToolCreate(tool_number=1, name="x", tool_type="plasma", diameter_mm=6.0)

    def test_unknown_tool_material_rejected(self):
        from pydantic import ValidationError
        from app.schemas.cam import ToolCreate

        with pytest.raises(ValidationError, match="material"):
            ToolCreate(tool_number=1, name="x", tool_type="endmill",
                       diameter_mm=6.0, material="cheese")

    def test_absurd_thread_pitch_rejected(self):
        """Tapping feed comes straight off the pitch, so a slip here strips threads."""
        from pydantic import ValidationError
        from app.schemas.cam import ToolCreate

        with pytest.raises(ValidationError, match="pitch"):
            ToolCreate(tool_number=1, name="tap", tool_type="tap",
                       diameter_mm=6.0, thread_pitch_mm=50.0)

    def test_zero_diameter_rejected(self):
        from pydantic import ValidationError
        from app.schemas.cam import ToolCreate

        with pytest.raises(ValidationError):
            ToolCreate(tool_number=1, name="x", tool_type="endmill", diameter_mm=0)

    def test_clearance_must_clear_safe_height(self):
        from pydantic import ValidationError
        from app.schemas.cam import CamJobRequest
        import uuid as _uuid

        with pytest.raises(ValidationError, match="clearance"):
            CamJobRequest(library_id=_uuid.uuid4(), safe_z_mm=20.0, clearance_z_mm=5.0)

    def test_unknown_post_rejected(self):
        from pydantic import ValidationError
        from app.schemas.cam import CamJobRequest
        import uuid as _uuid

        with pytest.raises(ValidationError):
            CamJobRequest(library_id=_uuid.uuid4(), post_processor="siemens")

    def test_pocket_needs_three_points(self):
        from pydantic import ValidationError
        from app.schemas.cam import PocketSpec

        with pytest.raises(ValidationError):
            PocketSpec(points=[(0, 0), (1, 1)], depth_mm=2.0)
