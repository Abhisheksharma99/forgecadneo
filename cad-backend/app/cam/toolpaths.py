"""
2.5D milling toolpaths from recognised features and a shop's tool library.

Scope is prismatic work — pockets, contours, drilled and tapped holes cut from
one setup, which is the bulk of a job shop's day and exactly what a plate part
like a fixture or bracket needs. Anything requiring 3D surfacing or multiple
setups is out of scope and is reported rather than silently approximated.

Coordinates here are machine coordinates: X right, Y up, Z0 at the top face of
the part with cuts running negative. Drawing geometry measures Y downwards from
the top of the view, so `features_from_sheet` performs that flip once, in one
place, rather than leaving every caller to remember it.

Polygon offsetting is delegated to FreeCAD in a subprocess (see
freecad_worker.py); everything else is local.
"""
from __future__ import annotations

import json
import math
import os
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path as FsPath
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from app.cam.feeds import compute_cutting_data, peck_depth
from app.cam.post import Move, Operation, Program

Point = Tuple[float, float]

# How far above the part rapid moves travel between features.
DEFAULT_SAFE_Z = 5.0
# Radial engagement as a fraction of cutter diameter for pocket clearing.
DEFAULT_STEPOVER_FRAC = 0.4
# Axial engagement as a fraction of cutter diameter per depth pass.
DEFAULT_STEPDOWN_FRAC = 0.5


class CamError(RuntimeError):
    """Raised when a job cannot be planned — no suitable tool, bad geometry."""


# ---------------------------------------------------------------------------
# Features
# ---------------------------------------------------------------------------

@dataclass
class HoleFeature:
    x: float
    y: float
    diameter_mm: float
    depth_mm: float
    threaded: bool = False
    thread_pitch_mm: Optional[float] = None
    label: str = ""


@dataclass
class PocketFeature:
    points: List[Point]
    depth_mm: float
    label: str = ""


@dataclass
class ContourFeature:
    points: List[Point]
    depth_mm: float
    side: str = "outside"  # "outside" | "inside"
    label: str = ""


@dataclass
class JobSpec:
    name: str = "part"
    material: str = "aluminium"
    stock_height_mm: float = 0.0
    safe_z_mm: float = DEFAULT_SAFE_Z
    clearance_z_mm: float = 15.0
    stepover_frac: float = DEFAULT_STEPOVER_FRAC
    stepdown_frac: float = DEFAULT_STEPDOWN_FRAC
    max_rpm: int = 12000
    # Stock left on pocket and contour walls for a finishing pass, in mm.
    finish_allowance_mm: float = 0.0
    spot_drill: bool = True


# ---------------------------------------------------------------------------
# FreeCAD offsetting subprocess
# ---------------------------------------------------------------------------

_WORKER = FsPath(__file__).with_name("freecad_worker.py")


def freecad_python() -> Optional[str]:
    """Path to the interpreter that can import FreeCAD, or None.

    FORGECAM_PYTHON overrides discovery; otherwise the conventional sibling
    conda environment is probed.
    """
    override = os.getenv("FORGECAM_PYTHON")
    if override and FsPath(override).is_file():
        return override
    candidates = [
        FsPath(sys.prefix).parent / "forgecam" / "bin" / "python",
        FsPath.home() / "miniconda3" / "envs" / "forgecam" / "bin" / "python",
        FsPath.home() / "miniforge3" / "envs" / "forgecam" / "bin" / "python",
    ]
    for c in candidates:
        if c.is_file():
            return str(c)
    return None


def offsetting_available() -> bool:
    return freecad_python() is not None


def _run_worker(request: Dict[str, Any], timeout: int = 120) -> List[Dict[str, Any]]:
    """Send an offsetting request to the FreeCAD worker and return its results."""
    python = freecad_python()
    if not python:
        raise CamError(
            "Toolpath generation needs FreeCAD. Create the environment with "
            "`conda create -n forgecam -c conda-forge freecad=1.1.3 python=3.13`, "
            "or point FORGECAM_PYTHON at an interpreter that can import FreeCAD."
        )

    env = dict(os.environ)
    # FreeCAD's extension modules sit in <prefix>/lib, not site-packages.
    prefix = FsPath(python).parent.parent
    env["PYTHONPATH"] = os.pathsep.join(
        p for p in [str(prefix / "lib"), env.get("PYTHONPATH", "")] if p
    )

    try:
        proc = subprocess.run(
            [python, str(_WORKER)],
            input=json.dumps(request),
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
        )
    except subprocess.TimeoutExpired:
        raise CamError("Toolpath generation timed out — the profile may be degenerate.")

    if proc.returncode != 0:
        raise CamError(f"FreeCAD worker failed: {proc.stderr.strip()[:400]}")
    try:
        payload = json.loads(proc.stdout)
    except json.JSONDecodeError:
        raise CamError(f"FreeCAD worker returned no result: {proc.stdout[:300]}")
    if not payload.get("ok"):
        raise CamError(f"Offsetting failed: {payload.get('error', 'unknown error')}")
    return payload["results"]


# ---------------------------------------------------------------------------
# Tool selection
# ---------------------------------------------------------------------------

_MILLING_TYPES = ("endmill", "bullnose", "ballmill")


def _by_type(tools: Iterable, *types: str) -> List:
    wanted = {t.lower() for t in types}
    return [t for t in tools if (getattr(t, "tool_type", "") or "").lower() in wanted]


def select_drill(tools: Iterable, diameter_mm: float, tol: float = 0.15) -> Optional[Any]:
    """Closest drill at or below the hole diameter; a hole is never cut oversize."""
    cands = [
        t for t in _by_type(tools, "drill")
        if t.diameter_mm <= diameter_mm + tol
    ]
    if not cands:
        return None
    return min(cands, key=lambda t: abs(t.diameter_mm - diameter_mm))


def select_tap(tools: Iterable, diameter_mm: float, pitch_mm: Optional[float]) -> Optional[Any]:
    """Tap matching the thread. Pitch must agree — a 10-32 will not cut 10-24."""
    cands = _by_type(tools, "tap")
    if pitch_mm:
        cands = [
            t for t in cands
            if t.thread_pitch_mm and abs(t.thread_pitch_mm - pitch_mm) < 0.02
        ]
    if not cands:
        return None
    return min(cands, key=lambda t: abs(t.diameter_mm - diameter_mm))


# Corner radii are measured from a tessellated boundary, so they carry a few
# percent of error. Sizing cutters against 95% of the measured radius keeps that
# error from selecting one that cannot actually reach the corner.
CORNER_FIT_MARGIN = 0.95


def select_endmill(tools: Iterable, max_radius_mm: Optional[float] = None) -> Optional[Any]:
    """Largest end mill that still fits the tightest corner it has to reach.

    A cutter bigger than the corner radius does not gouge — the offset simply
    cannot reach in, leaving stock — but picking one that fits produces a
    complete pocket in one operation.
    """
    cands = _by_type(tools, *_MILLING_TYPES)
    if max_radius_mm is not None:
        limit = max_radius_mm * CORNER_FIT_MARGIN
        fitting = [t for t in cands if t.diameter_mm / 2.0 <= limit + 1e-6]
        cands = fitting or cands
    if not cands:
        return None
    return max(cands, key=lambda t: t.diameter_mm)


def _signed_area(points: Sequence[Point]) -> float:
    total = 0.0
    for (x0, y0), (x1, y1) in zip(points, list(points[1:]) + [points[0]]):
        total += x0 * y1 - x1 * y0
    return total / 2.0


# Beyond this single-vertex turn, the boundary has a genuine corner rather than
# a finely discretised arc. CAD arcs tessellate to a few degrees per segment;
# a chamfer or a square corner turns far more in one step.
CORNER_TURN_LIMIT = math.radians(30)


def min_corner_radius(points: Sequence[Point]) -> Optional[float]:
    """Tightest filleted inside corner of a closed pocket boundary, in mm.

    This is the constraint on cutter size: a cutter larger than the tightest
    dimensioned fillet cannot reach into it and leaves stock behind.

    Two kinds of corner are deliberately excluded.

    Sharp corners impose no constraint at all — every round cutter leaves a
    radius in a square corner, and that is understood and accepted, so a sharp
    corner must not veto an otherwise good tool. They are told apart from arcs
    by how much the boundary turns at a single vertex: an arc tessellated to
    0.01mm turns a few degrees per segment, a real corner turns tens.

    Corners turning against the boundary's orientation are bumps protruding
    into the pocket. The cutter drives around the outside of those, so their
    radius is irrelevant.

    Returns None when the boundary has no concave arc — an all-sharp polygon,
    for instance, which any cutter can rough.
    """
    pts = list(points)
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    # Drop repeated points; a zero-length edge has no direction.
    pts = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-9]
    n = len(pts)
    if n < 3:
        return None

    edges = [(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1])
             for i in range(n)]
    lengths = [math.hypot(dx, dy) for dx, dy in edges]
    if sum(lengths) <= 0:
        return None

    headings = [math.atan2(dy, dx) for dx, dy in edges]
    orientation = 1.0 if _signed_area(pts) >= 0 else -1.0

    best = None
    for i in range(n):
        # Turn at vertex i, between the edge arriving and the edge leaving it.
        turn = (headings[i] - headings[i - 1] + math.pi) % (2 * math.pi) - math.pi
        if abs(turn) < 1e-9 or abs(turn) > CORNER_TURN_LIMIT:
            continue
        if turn * orientation < 0:
            continue
        # Arc length attributable to this vertex is half of each adjacent edge;
        # radius is that arc divided by the angle turned over it.
        arc = (lengths[i - 1] + lengths[i]) / 2.0
        radius = arc / abs(turn)
        if best is None or radius < best:
            best = radius
    return best


# ---------------------------------------------------------------------------
# Depth stepping
# ---------------------------------------------------------------------------

def depth_passes(depth_mm: float, step_mm: float) -> List[float]:
    """Successive Z levels (negative) down to -depth_mm, last pass exactly on size."""
    if depth_mm <= 0:
        return []
    step = max(step_mm, 1e-3)
    levels, z = [], 0.0
    while True:
        z = min(depth_mm, z + step)
        levels.append(-round(z, 4))
        if z >= depth_mm - 1e-9:
            break
    return levels


# ---------------------------------------------------------------------------
# Operation builders
# ---------------------------------------------------------------------------

def _cut_loops(
    loops: Sequence[Sequence[Point]],
    z: float,
    feed: float,
    plunge: float,
    safe_z: float,
) -> List[Move]:
    """Cut every loop at one Z: rapid over, plunge, run the loop, retract."""
    moves: List[Move] = []
    for loop in loops:
        if len(loop) < 2:
            continue
        x0, y0 = loop[0]
        moves.append(Move("rapid", z=safe_z))
        moves.append(Move("rapid", x=x0, y=y0))
        moves.append(Move("feed", z=z, feed=plunge))
        for x, y in loop[1:]:
            moves.append(Move("feed", x=x, y=y, feed=feed))
    if moves:
        moves.append(Move("rapid", z=safe_z))
    return moves


def _hole_operation(
    name: str,
    tool,
    holes: Sequence[HoleFeature],
    job: JobSpec,
    kind: str,
) -> Operation:
    cutting = compute_cutting_data(tool, job.material, max_rpm=job.max_rpm)
    op = Operation(
        name=name,
        tool_number=tool.tool_number,
        tool_name=tool.name,
        tool_diameter_mm=tool.diameter_mm,
        rpm=cutting.rpm,
        coolant=getattr(tool, "coolant", "flood") or "flood",
    )
    op.moves.append(Move("rapid", z=job.safe_z_mm))
    half_angle = math.radians((tool.point_angle_deg or 0) / 2.0)
    for h in holes:
        depth = h.depth_mm
        if kind == "spot":
            # Spotting cuts a starter cone the drill can follow. Depth is set so
            # the cone opens out to the hole diameter — any deeper leaves a
            # countersink wider than the hole itself.
            if half_angle <= 0:
                continue
            depth = (h.diameter_mm / 2.0) / math.tan(half_angle)
        elif kind == "drill" and half_angle > 0:
            # A twist drill's depth callout is to full diameter, so the conical
            # point has to go past it.
            depth += (tool.diameter_mm / 2.0) / math.tan(half_angle)
        op.moves.append(
            Move(
                kind="tap" if kind == "tap" else "drill",
                x=h.x,
                y=h.y,
                z=-abs(depth),
                retract_z=job.safe_z_mm,
                feed=cutting.feed_mm_min,
                peck=peck_depth(tool, abs(depth)) if kind == "drill" else None,
                pitch=h.thread_pitch_mm,
                comment=h.label or None,
            )
        )
    return op


# ---------------------------------------------------------------------------
# Planning
# ---------------------------------------------------------------------------

def plan_job(
    job: JobSpec,
    tools: Sequence,
    holes: Sequence[HoleFeature] = (),
    pockets: Sequence[PocketFeature] = (),
    contours: Sequence[ContourFeature] = (),
) -> Tuple[Program, List[str]]:
    """Build a complete milling program. Returns (program, warnings).

    Operations are ordered the way a machinist would run them: spot, drill, tap,
    then milling — so a drill entering a flat face is never chasing a pocket
    floor it has not been given.
    """
    if not tools:
        raise CamError("The selected tool library is empty — add tools before running CAM.")

    program = Program(
        name=job.name, safe_z_mm=job.safe_z_mm, clearance_z_mm=job.clearance_z_mm
    )
    warnings: List[str] = []

    threaded = [h for h in holes if h.threaded]
    plain = [h for h in holes if not h.threaded]

    # --- spot drilling ------------------------------------------------------
    if holes and job.spot_drill:
        spot = next(iter(_by_type(tools, "spotdrill", "centerdrill")), None)
        if spot:
            program.operations.append(
                _hole_operation("Spot drill", spot, list(holes), job, "spot")
            )
        else:
            warnings.append(
                "No spot drill in the library — holes are drilled without spotting, "
                "which can let the drill walk on entry."
            )

    # --- drilling -----------------------------------------------------------
    # Group by the drill each hole needs so one tool change covers all of them.
    by_drill: Dict[Any, List[HoleFeature]] = {}
    for h in list(plain) + list(threaded):
        drill = select_drill(tools, h.diameter_mm)
        if drill is None:
            warnings.append(
                f"No drill at or below Ø{h.diameter_mm:.3f}mm for the hole at "
                f"({h.x:.2f}, {h.y:.2f}) — it was skipped."
            )
            continue
        by_drill.setdefault(drill.tool_number, []).append(h)

    tool_by_number = {t.tool_number: t for t in tools}
    for number, group in sorted(by_drill.items()):
        tool = tool_by_number[number]
        program.operations.append(
            _hole_operation(f"Drill Ø{tool.diameter_mm:.3f}mm", tool, group, job, "drill")
        )

    # --- tapping ------------------------------------------------------------
    by_tap: Dict[Any, List[HoleFeature]] = {}
    for h in threaded:
        tap = select_tap(tools, h.diameter_mm, h.thread_pitch_mm)
        if tap is None:
            warnings.append(
                f"No tap matching the thread at ({h.x:.2f}, {h.y:.2f}) — "
                "the hole is drilled but left untapped."
            )
            continue
        by_tap.setdefault(tap.tool_number, []).append(h)

    for number, group in sorted(by_tap.items()):
        tool = tool_by_number[number]
        program.operations.append(
            _hole_operation(f"Tap {tool.name}", tool, group, job, "tap")
        )

    # --- pockets and contours ----------------------------------------------
    milling = list(pockets) + list(contours)
    if milling:
        program.operations.extend(_plan_milling(job, tools, pockets, contours, warnings))

    if not program.operations:
        raise CamError(
            "No machinable features were found. Check the tool library covers the "
            "hole sizes and that the part has pockets or profiles to cut."
        )
    return program, warnings


def _plan_milling(
    job: JobSpec,
    tools: Sequence,
    pockets: Sequence[PocketFeature],
    contours: Sequence[ContourFeature],
    warnings: List[str],
) -> List[Operation]:
    """Offset every milled feature in one worker round-trip, then build moves."""
    profiles: List[List[Point]] = []
    requests: List[Dict[str, Any]] = []
    plans: List[Tuple[str, Any, Any]] = []  # (kind, feature, tool)

    for pocket in pockets:
        radius_limit = min_corner_radius(pocket.points)
        tool = select_endmill(tools, radius_limit)
        if tool is None:
            warnings.append(f"No end mill available for pocket {pocket.label or ''}.")
            continue
        if radius_limit and tool.diameter_mm / 2.0 > radius_limit * CORNER_FIT_MARGIN + 1e-6:
            warnings.append(
                f"Smallest end mill (Ø{tool.diameter_mm:.3f}mm) is larger than the "
                f"pocket's tightest radius ({radius_limit:.3f}mm); corners will be "
                "left with stock."
            )
        profiles.append(pocket.points)
        requests.append({
            "profile": len(profiles) - 1,
            "kind": "pocket",
            "tool_radius": tool.diameter_mm / 2.0,
            "stepover": max(0.1, tool.diameter_mm * job.stepover_frac),
            "allowance": job.finish_allowance_mm,
        })
        plans.append(("pocket", pocket, tool))

    for contour in contours:
        tool = select_endmill(tools)
        if tool is None:
            warnings.append("No end mill available for contouring.")
            continue
        profiles.append(contour.points)
        requests.append({
            "profile": len(profiles) - 1,
            "kind": "contour",
            "tool_radius": tool.diameter_mm / 2.0,
            "side": contour.side,
            "allowance": job.finish_allowance_mm,
        })
        plans.append(("contour", contour, tool))

    if not requests:
        return []

    results = _run_worker({"profiles": profiles, "requests": requests})

    operations: List[Operation] = []
    for (kind, feature, tool), result in zip(plans, results):
        loops = result["loops"]
        if not loops:
            warnings.append(
                f"{kind.title()} {feature.label or ''} produced no toolpath — the "
                f"Ø{tool.diameter_mm:.3f}mm cutter does not fit inside it."
            )
            continue

        cutting = compute_cutting_data(tool, job.material, max_rpm=job.max_rpm)
        max_doc = getattr(tool, "max_doc_mm", None) or tool.diameter_mm * job.stepdown_frac
        levels = depth_passes(feature.depth_mm, max_doc)

        op = Operation(
            name=f"{kind.title()} {feature.label}".strip(),
            tool_number=tool.tool_number,
            tool_name=tool.name,
            tool_diameter_mm=tool.diameter_mm,
            rpm=cutting.rpm,
            coolant=getattr(tool, "coolant", "flood") or "flood",
        )
        for z in levels:
            op.moves.extend(
                _cut_loops(loops, z, cutting.feed_mm_min, cutting.plunge_mm_min, job.safe_z_mm)
            )
        operations.append(op)

    return operations


# ---------------------------------------------------------------------------
# Bridging recovered drawing geometry into machine coordinates
# ---------------------------------------------------------------------------

def features_from_sheet(
    sheet,
    part_height_mm: float,
    unit_scale: float,
    pocket_depth_mm: float,
    hole_depth_mm: float,
    thread_pitch_mm: Optional[float] = None,
) -> Tuple[List[HoleFeature], List[PocketFeature]]:
    """Convert one recovered drawing sheet into machine-coordinate features.

    Drawing geometry measures Y downwards from the top of the view; machine Y
    runs up. The flip happens here, once, so nothing downstream has to think
    about it. `unit_scale` converts drawing units to mm (25.4 for an inch
    drawing, 1.0 for a metric one).
    """
    def to_machine(x: float, y: float) -> Point:
        return (round(x * unit_scale, 4), round(part_height_mm - y * unit_scale, 4))

    holes = [
        HoleFeature(
            *to_machine(c.cx, c.cy),
            diameter_mm=c.diameter * unit_scale,
            depth_mm=hole_depth_mm,
            threaded=thread_pitch_mm is not None,
            thread_pitch_mm=thread_pitch_mm,
        )
        for c in sheet.circles
    ]
    pockets = [
        PocketFeature(
            points=[to_machine(x, y) for x, y in prof.points],
            depth_mm=pocket_depth_mm,
            label=f"profile {i + 1}",
        )
        for i, prof in enumerate(sheet.profiles)
    ]
    return holes, pockets
