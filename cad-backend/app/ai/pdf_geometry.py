"""
Exact 2D geometry recovery from CAD-exported PDF drawings.

A drawing PDF carries the real vector geometry the CAD system plotted — every
line, arc and circle, at exact coordinates. Asking a vision model to eyeball
that geometry off a raster throws all of it away, and complex profiles (pockets
with tangent arcs, scalloped edges, ramps) come back wrong.

This module recovers the geometry directly:

  1. Collect every stroked path on the sheet as a polyline.
  2. Snap endpoints and build a graph, then iteratively drop dangling chains —
     that removes dimension lines, witness lines, leaders and centrelines,
     which are open, and keeps profiles, which are closed.
  3. Group what remains into connected components and trace each as an ordered
     loop, preferring the straightest continuation at junctions so a leader
     stub touching a profile does not derail the walk.
  4. Recover the plot scale by matching the main view's bounding box against
     the dimension values in the sheet's text layer, so coordinates come out in
     real drawing units rather than PDF points.

The result is fed to the model as exact coordinates alongside the rasterised
sheet. Geometry it can measure beats geometry it has to guess at.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Set, Tuple

# Endpoint snapping tolerance in PDF points (1 pt = 1/72"). CAD exports place
# coincident endpoints to well under this; 0.35pt is tight enough not to weld
# genuinely distinct features on a densely dimensioned sheet.
SNAP_TOL = 0.35

# A traced loop is reported as a circle when every point sits within this
# fraction of the mean radius.
CIRCLE_TOL = 0.04

# Douglas-Peucker tolerance, as a fraction of the sheet's main view size. Keeps
# arc curvature while dropping the redundant collinear points a flattened
# bezier leaves behind.
SIMPLIFY_FRAC = 0.0015

Point = Tuple[float, float]
Node = Tuple[int, int]


@dataclass
class Circle:
    """A circular feature — a drilled/tapped hole, a boss, a fillet arc.

    A tapped hole plots as concentric circles (tap drill plus thread crest), so
    every diameter found on one centre is kept together as a single feature.
    """
    cx: float
    cy: float
    diameter: float
    diameters: List[float] = field(default_factory=list)

    def __post_init__(self):
        if not self.diameters:
            self.diameters = [self.diameter]

    def describe(self, nd: int = 3) -> str:
        ds = "/".join(f"{d:.{nd}f}" for d in sorted(self.diameters))
        return f"d{ds} @ ({self.cx:.{nd}f},{self.cy:.{nd}f})"


@dataclass
class Profile:
    """A closed non-circular loop — an outline, a pocket, a slot.

    `points` keeps the full traced resolution, because downstream CAM measures
    corner radii off it to choose a cutter and a coarsened arc reads as a
    tighter corner than the part actually has. Prompt text uses `simplified()`.
    """
    points: List[Point]
    width: float
    height: float
    x: float
    y: float

    def simplified(self, tol: float) -> List[Point]:
        """Points with redundant collinear runs removed, for compact display."""
        return _simplify(self.points, tol)

    def describe(self, nd: int = 3) -> str:
        return (
            f"{self.width:.{nd}f} x {self.height:.{nd}f} "
            f"at ({self.x:.{nd}f},{self.y:.{nd}f}), {len(self.points)} points"
        )


@dataclass
class SheetGeometry:
    """Recovered geometry for one sheet, in drawing units where scale is known."""
    index: int
    n_sheets: int
    units: Optional[str] = None
    scale_pts_per_unit: Optional[float] = None
    scale_basis: Optional[str] = None
    outline: Optional[Profile] = None
    circles: List[Circle] = field(default_factory=list)
    profiles: List[Profile] = field(default_factory=list)
    # Size of each loop lying outside the main view — the other orthographic
    # views, section views and the isometric. Reported as sizes only: their
    # coordinates are in a different view's frame and would be misleading.
    other_views: List[Tuple[float, float]] = field(default_factory=list)

    @property
    def resolved(self) -> bool:
        """True when coordinates are in drawing units rather than PDF points."""
        return self.scale_pts_per_unit is not None


# ---------------------------------------------------------------------------
# Graph construction
# ---------------------------------------------------------------------------

def _snap(p: Point) -> Node:
    return (round(p[0] / SNAP_TOL), round(p[1] / SNAP_TOL))


def _unsnap(n: Node) -> Point:
    return (n[0] * SNAP_TOL, n[1] * SNAP_TOL)


def _build_graph(page) -> Tuple[Dict[Node, Set[Node]], Dict[Node, Point]]:
    """Undirected graph of every stroked path segment on the page.

    Returns the adjacency map plus the true coordinate of each node. Snapping
    exists only to decide which endpoints are the same point; the snapped grid
    is far coarser than the drawing's precision, so quantised coordinates must
    never escape into the output — reading them back as geometry turns every
    tessellated arc into a staircase and makes fillets measure far tighter than
    they are.
    """
    adj: Dict[Node, Set[Node]] = {}
    coords: Dict[Node, Point] = {}
    objects = (page.lines or []) + (page.curves or []) + (page.rects or [])
    for obj in objects:
        if not obj.get("stroke"):
            continue
        pts = list(obj.get("pts") or [])
        # pdfplumber reports a rectangle as its four corners without repeating
        # the first, so the ring has to be closed explicitly — otherwise it
        # looks like an open chain and gets pruned away as a dimension line.
        if obj.get("object_type") == "rect" and len(pts) >= 3 and pts[0] != pts[-1]:
            pts.append(pts[0])
        for a, b in zip(pts, pts[1:]):
            na, nb = _snap(a), _snap(b)
            if na == nb:
                continue
            coords.setdefault(na, (float(a[0]), float(a[1])))
            coords.setdefault(nb, (float(b[0]), float(b[1])))
            adj.setdefault(na, set()).add(nb)
            adj.setdefault(nb, set()).add(na)
    return adj, coords


def _prune_dangling(adj: Dict[Node, Set[Node]]) -> Dict[Node, Set[Node]]:
    """Repeatedly drop degree-≤1 nodes.

    Dimension lines, witness lines, leaders, centrelines and section arrows are
    open chains, so they erode away entirely. Closed geometry survives intact.
    """
    leaves = [n for n, e in adj.items() if len(e) <= 1]
    while leaves:
        n = leaves.pop()
        if n not in adj:
            continue
        for m in adj.pop(n):
            adj[m].discard(n)
            if len(adj[m]) <= 1:
                leaves.append(m)
    return adj


def _components(adj: Dict[Node, Set[Node]]) -> List[List[Node]]:
    seen: Set[Node] = set()
    out: List[List[Node]] = []
    for start in adj:
        if start in seen:
            continue
        stack, comp = [start], []
        while stack:
            n = stack.pop()
            if n in seen:
                continue
            seen.add(n)
            comp.append(n)
            stack.extend(adj[n] - seen)
        out.append(comp)
    return out


def _trace_loop(
    comp: Sequence[Node],
    adj: Dict[Node, Set[Node]],
    coords: Optional[Dict[Node, Point]] = None,
) -> List[Point]:
    """Walk a component into an ordered point list.

    At a junction (a leader stub that survived pruning, or a self-tangency) the
    walk continues in the straightest available direction, which follows the
    real profile rather than turning off down the stub.

    `coords` supplies each node's true position; without it the snapped grid
    position is used, which is only good enough for topology.
    """
    at = (lambda n: coords[n]) if coords else _unsnap
    members = set(comp)
    start = min(comp)  # leftmost-lowest: deterministic, and on the outer boundary
    path = [start]
    visited = {start}
    prev: Optional[Node] = None
    cur = start

    while True:
        options = [m for m in adj[cur] if m in members and m not in visited]
        if not options:
            break
        if prev is None or len(options) == 1:
            nxt = options[0] if len(options) == 1 else min(options)
        else:
            px, py = at(prev)
            cx, cy = at(cur)
            indir = math.atan2(cy - py, cx - px)

            def turn(m: Node) -> float:
                mx, my = at(m)
                d = math.atan2(my - cy, mx - cx) - indir
                return abs((d + math.pi) % (2 * math.pi) - math.pi)

            nxt = min(options, key=turn)
        path.append(nxt)
        visited.add(nxt)
        prev, cur = cur, nxt

    return [at(n) for n in path]


# ---------------------------------------------------------------------------
# Geometry classification
# ---------------------------------------------------------------------------

def _bbox(pts: Sequence[Point]) -> Tuple[float, float, float, float]:
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def _as_circle(pts: Sequence[Point]) -> Optional[Tuple[float, float, float]]:
    """Return (cx, cy, diameter) when the loop is circular within tolerance."""
    if len(pts) < 8:
        return None
    x0, y0, x1, y1 = _bbox(pts)
    w, h = x1 - x0, y1 - y0
    if w <= 0 or h <= 0 or abs(w - h) > CIRCLE_TOL * max(w, h):
        return None
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    radii = [math.hypot(p[0] - cx, p[1] - cy) for p in pts]
    mean_r = sum(radii) / len(radii)
    if mean_r <= 0:
        return None
    if max(abs(r - mean_r) for r in radii) > CIRCLE_TOL * mean_r:
        return None
    return cx, cy, 2 * mean_r


def _axis_aligned_fraction(pts: Sequence[Point]) -> float:
    """Share of total edge length running horizontal or vertical.

    Orthographic views are dominated by axis-aligned edges; isometric views and
    section hatching are not, which is how the main view is picked out.
    """
    total = aligned = 0.0
    for a, b in zip(pts, pts[1:]):
        dx, dy = abs(b[0] - a[0]), abs(b[1] - a[1])
        length = math.hypot(dx, dy)
        if length <= 0:
            continue
        total += length
        if dx < 1e-6 or dy < 1e-6 or min(dx, dy) / max(dx, dy) < 0.02:
            aligned += length
    return aligned / total if total else 0.0


def _simplify(pts: Sequence[Point], tol: float) -> List[Point]:
    """Douglas-Peucker, iterative so a long flattened bezier cannot blow the stack."""
    if len(pts) < 3:
        return list(pts)
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        ax, ay = pts[lo]
        bx, by = pts[hi]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy)
        best_i, best_d = -1, tol
        for i in range(lo + 1, hi):
            px, py = pts[i]
            if norm == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs(dy * px - dx * py + bx * ay - by * ax) / norm
            if d > best_d:
                best_i, best_d = i, d
        if best_i >= 0:
            keep[best_i] = True
            stack.append((lo, best_i))
            stack.append((best_i, hi))
    return [p for p, k in zip(pts, keep) if k]


# ---------------------------------------------------------------------------
# Scale recovery
# ---------------------------------------------------------------------------

_VALUE_RE = re.compile(r"(?<![\d.])(\d*\.\d+|\d+)(?![\d.])")


def _dimension_values(text: str) -> List[float]:
    """Plausible dimension magnitudes from a sheet's text layer."""
    out = []
    for m in _VALUE_RE.finditer(text):
        try:
            v = float(m.group(1))
        except ValueError:
            continue
        if 0.01 <= v <= 10000:
            out.append(v)
    return out


def _detect_scale(
    width_pts: float, height_pts: float, values: Sequence[float]
) -> Optional[Tuple[float, str]]:
    """Recover plot scale by matching the main view's bbox to two dimensions.

    The overall width and height of a view are almost always both dimensioned,
    so the pair whose ratio matches the bbox ratio — and which agrees on a
    single scale factor — identifies the scale and validates itself.
    """
    if width_pts <= 0 or height_pts <= 0 or not values:
        return None
    target = width_pts / height_pts
    uniq = sorted(set(values), reverse=True)

    best = None
    for w in uniq:
        for h in uniq:
            if h <= 0 or w < h:
                continue
            if abs(w / h - target) > 0.01 * target:
                continue
            sw, sh = width_pts / w, height_pts / h
            if abs(sw - sh) > 0.01 * sw:
                continue
            scale = (sw + sh) / 2
            # Prefer the largest matching pair: the overall envelope, not a
            # coincidentally proportioned internal feature.
            if best is None or w > best[1]:
                best = (scale, w, h)
    if best is None:
        return None
    scale, w, h = best
    return scale, f"{w:g} x {h:g}"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def extract_sheet_geometry(
    pdf_path: str, max_pages: int = 8
) -> List[SheetGeometry]:
    """Recover per-sheet geometry from a CAD-exported PDF.

    Returns an empty list for scanned/raster PDFs and anything else without a
    usable vector layer.
    """
    try:
        import pdfplumber
    except ImportError:
        return []

    from app.ai.multi_model_client import detect_drawing_units

    try:
        with pdfplumber.open(pdf_path) as pdf:
            pages = pdf.pages[:max_pages]
            n_sheets = len(pdf.pages)
            corpus = " ".join(
                " ".join(w["text"] for w in (p.extract_words() or [])) for p in pages
            )
            units = detect_drawing_units(corpus)
            return [
                _extract_page(page, i, n_sheets, units) for i, page in enumerate(pages)
            ]
    except Exception as e:  # malformed PDFs are the caller's normal case
        print(f"[PDF Geometry] extraction failed for {pdf_path}: {e}")
        return []


def _extract_page(page, index: int, n_sheets: int, units: Optional[str]) -> SheetGeometry:
    sheet = SheetGeometry(index=index, n_sheets=n_sheets, units=units)

    adj, coords = _build_graph(page)
    adj = _prune_dangling(adj)
    if not adj:
        return sheet

    page_area = float(page.width) * float(page.height)
    loops: List[List[Point]] = []
    for comp in _components(adj):
        if len(comp) < 3:
            continue
        pts = _trace_loop(comp, adj, coords)
        x0, y0, x1, y1 = _bbox(pts)
        area = (x1 - x0) * (y1 - y0)
        # Drop the sheet border/frame and sub-pixel noise
        if area > 0.5 * page_area or area < 1.0:
            continue
        loops.append(pts)
    if not loops:
        return sheet

    # The main view: the largest predominantly axis-aligned loop. Isometric
    # views and hatched sections fail the alignment test.
    ortho = [lp for lp in loops if _axis_aligned_fraction(lp) >= 0.5]
    main = max(ortho or loops, key=lambda lp: (lambda b: (b[2] - b[0]) * (b[3] - b[1]))(_bbox(lp)))
    mx0, my0, mx1, my1 = _bbox(main)

    words = page.extract_words() or []
    text = " ".join(w["text"] for w in words)
    detected = _detect_scale(mx1 - mx0, my1 - my0, _dimension_values(text))
    if detected:
        sheet.scale_pts_per_unit, sheet.scale_basis = detected
    scale = sheet.scale_pts_per_unit or 1.0

    def to_units(p: Point) -> Point:
        # pdfplumber's `pts` are already top-down (unlike its y0/y1, which are
        # PDF-native bottom-up), so subtracting the view's minimum y gives
        # distance from its top edge — the datum ordinate dimensions use.
        return ((p[0] - mx0) / scale, (p[1] - my0) / scale)

    simp_tol = SIMPLIFY_FRAC * max(mx1 - mx0, my1 - my0)

    # Everything outside the main view belongs to another view (side, section,
    # isometric); its coordinates are in that view's frame, not this one's.
    pad = 0.01 * max(mx1 - mx0, my1 - my0)

    def inside_main(pts: Sequence[Point]) -> bool:
        x0, y0, x1, y1 = _bbox(pts)
        return (
            x0 >= mx0 - pad and x1 <= mx1 + pad
            and y0 >= my0 - pad and y1 <= my1 + pad
        )

    def make_profile(loop: Sequence[Point]) -> Optional[Profile]:
        pts = [to_units(p) for p in loop]
        # Dimension arrowheads are filled triangles left stranded once their
        # dimension line is pruned. A real feature has more than three corners.
        if len(_simplify(pts, simp_tol)) <= 3:
            return None
        x0, y0, x1, y1 = _bbox(pts)
        return Profile(pts, x1 - x0, y1 - y0, x0, y0)

    for lp in loops:
        if lp is main:
            pts = [to_units(p) for p in lp]
            x0, y0, x1, y1 = _bbox(pts)
            sheet.outline = Profile(pts, x1 - x0, y1 - y0, x0, y0)
            continue

        if not inside_main(lp):
            bx0, by0, bx1, by1 = _bbox(lp)
            sheet.other_views.append(((bx1 - bx0) / scale, (by1 - by0) / scale))
            continue

        circle = _as_circle(lp)
        if circle:
            cx, cy, d = circle
            ux, uy = to_units((cx, cy))
            sheet.circles.append(Circle(ux, uy, d / scale))
            continue

        prof = make_profile(lp)
        if prof is not None:
            sheet.profiles.append(prof)

    sheet.circles = _merge_concentric(sheet.circles)
    sheet.circles.sort(key=lambda c: (round(c.cy, 3), round(c.cx, 3)))
    sheet.profiles.sort(key=lambda p: -(p.width * p.height))
    return sheet


def _merge_concentric(circles: List[Circle], tol: float = 0.01) -> List[Circle]:
    """Collapse circles sharing a centre into one feature carrying every diameter."""
    merged: List[Circle] = []
    for c in circles:
        for m in merged:
            if abs(m.cx - c.cx) <= tol and abs(m.cy - c.cy) <= tol:
                m.diameters.extend(c.diameters)
                m.diameter = min(m.diameters)
                break
        else:
            merged.append(c)
    return merged


def classify_sheet_set(sheets: Sequence[SheetGeometry], tol: float = 0.02) -> str:
    """Decide what a multi-sheet drawing set actually contains.

    "progressive" — one part shown at successive machining stages. Every sheet
        plots the same outer envelope because it is the same piece of metal;
        later sheets only remove material. Must be modelled as ONE solid.
    "multi-part"  — genuinely different parts, one per sheet. Envelopes differ.
    "single"      — a single sheet.
    "unknown"     — not enough resolved geometry to tell.

    The envelope comparison is the reliable signal: three sheets agreeing on
    their outline to within a couple of percent are the same part, and three
    different parts essentially never match.
    """
    resolved = [s for s in sheets if s.resolved and s.outline is not None]
    if not resolved:
        return "unknown"
    if len(sheets) == 1:
        return "single"
    if len(resolved) < 2:
        return "unknown"

    widths = [s.outline.width for s in resolved]
    heights = [s.outline.height for s in resolved]

    def agrees(values: Sequence[float]) -> bool:
        largest = max(values)
        return largest > 0 and (max(values) - min(values)) / largest <= tol

    return "progressive" if agrees(widths) and agrees(heights) else "multi-part"


def format_geometry_context(
    sheets: Sequence[SheetGeometry], max_profile_points: int = 80
) -> Optional[str]:
    """Render recovered geometry as compact text for the model prompt."""
    resolved = [
        s for s in sheets
        if s.resolved and (s.outline or s.circles or s.profiles)
    ]
    if not resolved:
        return None

    unit = resolved[0].units or "drawing units"
    out = [
        "[PDF Exact Geometry] Measured from the drawing's own vector data, in "
        f"{unit}. Origin is each view's top-left corner, X right, Y down — the "
        "datum the ordinate dimensions use. Use these numbers in preference to "
        "anything you read off the image.\n"
        "They carry about ±0.01 of plot-line width, so round each one to the "
        "dimension called out on the sheet (a measured 0.288 against a "
        "dimensioned .300 is .300). Closed profiles are exact outlines — "
        "extrude them as polygons rather than rebuilding them from primitives."
    ]

    for s in resolved:
        head = f"-- SHEET {s.index + 1} OF {s.n_sheets}"
        if s.scale_basis:
            head += f" (scale resolved against {s.scale_basis})"
        out.append(head)

        if s.outline:
            out.append(f"Main view outline: {s.outline.describe()}")
        if s.circles:
            listed = "; ".join(c.describe() for c in s.circles[:40])
            out.append(f"Circles in main view ({len(s.circles)}): {listed}")
        if s.other_views:
            sizes = ", ".join(
                f"{w:.3f} x {h:.3f}" for w, h in sorted(s.other_views, reverse=True)[:4]
            )
            out.append(
                f"Other views on this sheet (sizes only, different datum): {sizes}"
            )
        for i, prof in enumerate(s.profiles[:4], 1):
            # Full resolution is kept for CAM; prompt text only needs the shape.
            pts = prof.simplified(SIMPLIFY_FRAC * max(prof.width, prof.height))
            if len(pts) > max_profile_points:
                step = len(pts) / max_profile_points
                pts = [pts[int(k * step)] for k in range(max_profile_points)]
            coords = " ".join(f"[{x:.3f},{y:.3f}]" for x, y in pts)
            out.append(
                f"Closed profile {i}: {prof.width:.3f} x {prof.height:.3f} at "
                f"({prof.x:.3f},{prof.y:.3f}), {len(pts)} points\n  {coords}"
            )

    return "\n".join(out)
