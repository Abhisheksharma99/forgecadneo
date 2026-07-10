"""3D→2D projection engine for the drawing module (Feature A, P1.1–P1.3).

HLR (hidden-line-removal) projection using pythonocc-core 7.9.0.

Coordinate convention:
    HLRBRep_HLRToShape returns edges in ax2-local coordinates where
    point.X() → view-horizontal (u) and point.Y() → view-vertical (v).
    Z is the depth component (≈ 0 after projection).  All 2D coordinates in
    the returned ViewProjection objects are therefore (point.X(), point.Y()).

Circle detection:
    A circular edge projects as a true circle only when its axis is parallel
    to the projection direction.  In ax2-local space the projection direction
    IS the local Z-axis, so the test reduces to |axis.Z()| ≈ 1.
"""

from __future__ import annotations

import math
from typing import Optional

from app.core.drawing.types import (
    CircleRecord,
    PartProjection,
    Point2D,
    Polyline2D,
    ViewName,
    ViewProjection,
)

_DEFLECTION_DIVISOR = 2000.0
_DEFLECTION_MIN = 0.02
_CIRCLE_TOL = 1e-6      # tolerance for |axis.Z| vs 1.0
_FULL_CIRCLE_TOL = 1e-4  # tolerance for |param_range - 2π|
_STL_DECIMATE_LIMIT = 50_000
_DEFAULT_VIEWS: list[ViewName] = [
    ViewName.FRONT, ViewName.TOP, ViewName.RIGHT, ViewName.ISO
]


# ---------------------------------------------------------------------------
# Axis definitions for each view
# ---------------------------------------------------------------------------

def _make_ax2(view: ViewName):
    """Return the gp_Ax2 for a view.

    Arg is main-direction (pointing to the viewer from the part), and X
    direction (view-right).  The OCC HLR algo uses these to build the
    orthographic projection matrix.
    """
    from OCC.Core.gp import gp_Ax2, gp_Pnt, gp_Dir

    if view == ViewName.FRONT:
        # Eye at -Y; u=X, v=Z  (Y-local = main×x = (0,-1,0)×(1,0,0) = (0,0,1))
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, -1, 0), gp_Dir(1, 0, 0))
    elif view == ViewName.TOP:
        # Eye at +Z; u=X, v=Y  (Y-local = (0,0,1)×(1,0,0) = (0,1,0))
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1), gp_Dir(1, 0, 0))
    elif view == ViewName.BOTTOM:
        # Eye at -Z; u=X, v=-Y  (Y-local = (0,0,-1)×(1,0,0) = (0,-1,0))
        # Left/right matches FRONT; "up" in view = -Y (front face of part at top of view).
        # Third-angle fold: BOTTOM placed below FRONT; top of BOTTOM → front face of part
        # which is adjacent to FRONT's lower edge on paper.
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, 0, -1), gp_Dir(1, 0, 0))
    elif view == ViewName.RIGHT:
        # Eye at +X; u=-Y, v=Z  (Y-local = (1,0,0)×(0,1,0) = (0,0,1))
        # Wait — original was gp_Dir(0,1,0); keep for back-compat.
        # u=+Y (right in view = +Y model), so right of part faces right in view.
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(1, 0, 0), gp_Dir(0, 1, 0))
    elif view == ViewName.LEFT:
        # Eye at -X; u=-Y, v=Z  (Y-local = (-1,0,0)×(0,-1,0) = (0,0,1))
        # x_dir=(0,-1,0): u = -model_Y.  The model's -Y face (front face) maps to
        # high u = right side of LEFT view, which is adjacent to FRONT's left edge
        # on paper when LEFT is placed to the left of FRONT.  ✓ third-angle convention.
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(-1, 0, 0), gp_Dir(0, -1, 0))
    elif view == ViewName.BACK:
        # Eye at +Y; u=-X, v=Z  (Y-local = (0,1,0)×(-1,0,0) = (0,0,1))
        # x_dir=(-1,0,0): u = -model_X.  Part's right side (+X) maps to low u
        # (left in BACK view).  When BACK is placed to the right of RIGHT on paper
        # the left edge of BACK is adjacent to RIGHT's right edge.  ✓ mirror of FRONT.
        return gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, 1, 0), gp_Dir(-1, 0, 0))
    elif view == ViewName.ISO:
        # Eye at (1,-1,1) normalized, Z-up
        # x_dir = normalize(Z_up × main) = normalize((1/√3, 1/√3, 0))
        inv_sqrt3 = 1.0 / math.sqrt(3.0)
        inv_sqrt2 = 1.0 / math.sqrt(2.0)
        return gp_Ax2(
            gp_Pnt(0, 0, 0),
            gp_Dir(inv_sqrt3, -inv_sqrt3, inv_sqrt3),
            gp_Dir(inv_sqrt2, inv_sqrt2, 0.0),
        )
    else:
        raise ValueError(f"Unknown view: {view}")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _bbox_diag(shape) -> float:
    """Return the diagonal length of the 3-D bounding box of *shape*."""
    from OCC.Core.Bnd import Bnd_Box
    from OCC.Core.BRepBndLib import brepbndlib

    b = Bnd_Box()
    brepbndlib.Add(shape, b)
    xmin, ymin, zmin, xmax, ymax, zmax = b.Get()
    return math.sqrt(
        (xmax - xmin) ** 2 + (ymax - ymin) ** 2 + (zmax - zmin) ** 2
    )


def _deflection_for(shape) -> float:
    diag = _bbox_diag(shape)
    return max(_DEFLECTION_MIN, diag / _DEFLECTION_DIVISOR)


def _compute_bbox2d(
    polylines: list[Polyline2D],
) -> tuple[float, float, float, float]:
    """Return (xmin, ymin, xmax, ymax) from all polyline points.

    Returns a zero-area bbox at origin if there are no points.
    """
    pts: list[Point2D] = []
    for pl in polylines:
        pts.extend(pl.points)
    if not pts:
        return (0.0, 0.0, 0.0, 0.0)
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return (min(xs), min(ys), max(xs), max(ys))


def _extract_edges_from_compound(
    compound,
    hidden: bool,
    deflection: float,
) -> tuple[list[Polyline2D], list[CircleRecord]]:
    """Discretize all edges in *compound* into polylines; detect circles."""
    from OCC.Core.BRepAdaptor import BRepAdaptor_Curve
    from OCC.Core.GCPnts import GCPnts_QuasiUniformDeflection
    from OCC.Core.GeomAbs import GeomAbs_Circle
    from OCC.Core.TopAbs import TopAbs_EDGE
    from OCC.Core.TopExp import TopExp_Explorer

    polylines: list[Polyline2D] = []
    circles: list[CircleRecord] = []

    if compound is None or compound.IsNull():
        return polylines, circles

    exp = TopExp_Explorer(compound, TopAbs_EDGE)
    while exp.More():
        edge = exp.Current()
        adaptor = BRepAdaptor_Curve(edge)

        # --- Circle detection ---
        if adaptor.GetType() == GeomAbs_Circle:
            circ = adaptor.Circle()
            axis_dir = circ.Axis().Direction()
            # In ax2-local space the projection direction is the local Z-axis.
            # A circle projects as a true circle iff |axis.Z| ≈ 1.
            if abs(abs(axis_dir.Z()) - 1.0) < _CIRCLE_TOL:
                f = adaptor.FirstParameter()
                lo = adaptor.LastParameter()
                is_full = abs(abs(lo - f) - 2.0 * math.pi) < _FULL_CIRCLE_TOL
                center = circ.Location()
                circles.append(
                    CircleRecord(
                        center=(center.X(), center.Y()),
                        radius=circ.Radius(),
                        is_full_circle=is_full,
                        hidden=hidden,
                    )
                )

        # --- Discretize edge into polyline ---
        disc = GCPnts_QuasiUniformDeflection()
        disc.Initialize(adaptor, deflection)
        if disc.IsDone() and disc.NbPoints() >= 2:
            pts: list[Point2D] = [
                (disc.Value(i).X(), disc.Value(i).Y())
                for i in range(1, disc.NbPoints() + 1)
            ]
            polylines.append(Polyline2D(points=pts))

        exp.Next()

    return polylines, circles


def _run_exact_hlr(shape, ax2):
    """Run HLRBRep_Algo and return HLRBRep_HLRToShape."""
    from OCC.Core.HLRAlgo import HLRAlgo_Projector
    from OCC.Core.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape

    projector = HLRAlgo_Projector(ax2)
    hlr = HLRBRep_Algo()
    hlr.Add(shape)
    hlr.Projector(projector)
    hlr.Update()
    hlr.Hide()
    return HLRBRep_HLRToShape(hlr)


def _run_poly_hlr(shape, ax2):
    """Run HLRBRep_PolyAlgo and return HLRBRep_PolyHLRToShape.

    Falls back to None on failure (caller will use exact HLR instead).
    """
    from OCC.Core.BRepMesh import BRepMesh_IncrementalMesh
    from OCC.Core.HLRAlgo import HLRAlgo_Projector
    from OCC.Core.HLRBRep import HLRBRep_PolyAlgo, HLRBRep_PolyHLRToShape

    try:
        BRepMesh_IncrementalMesh(shape, 0.5)
        projector = HLRAlgo_Projector(ax2)
        poly = HLRBRep_PolyAlgo()
        poly.Projector(projector)
        poly.Load(shape)
        poly.Update()
        to_shape = HLRBRep_PolyHLRToShape()
        to_shape.Update(poly)
        return to_shape
    except Exception:
        return None


def _collect_from_to_shape(to_shape, deflection: float, use_poly: bool):
    """Gather polylines + circles from a ToShape object.

    Handles both HLRBRep_HLRToShape (exact) and HLRBRep_PolyHLRToShape (poly)
    since both expose .VCompound(), .HCompound(), .OutLineVCompound().
    """
    visible_polys: list[Polyline2D] = []
    hidden_polys: list[Polyline2D] = []
    circles: list[CircleRecord] = []

    def _try_compound(method_name: str):
        try:
            return getattr(to_shape, method_name)()
        except Exception:
            return None

    # Visible compounds (including silhouette outlines)
    for compound_name in ("VCompound", "OutLineVCompound"):
        compound = _try_compound(compound_name)
        pl, ci = _extract_edges_from_compound(compound, hidden=False, deflection=deflection)
        visible_polys.extend(pl)
        circles.extend(ci)

    # Hidden compounds
    compound = _try_compound("HCompound")
    pl, ci = _extract_edges_from_compound(compound, hidden=True, deflection=deflection)
    hidden_polys.extend(pl)
    circles.extend(ci)

    return visible_polys, hidden_polys, circles


# ---------------------------------------------------------------------------
# FIX 4 — Mesh circle fitting (Kasa algebraic least-squares)
# ---------------------------------------------------------------------------

def _fit_circle_kasa(
    points: list[Point2D],
) -> "tuple[Point2D, float] | None":
    """Kasa algebraic circle fit.

    Solves x² + y² + D·x + E·y + F = 0 via least-squares.
    Center = (-D/2, -E/2), radius = sqrt(cx² + cy² - F).

    Returns ((cx, cy), radius) or None when the fit is singular or the
    max radial deviation exceeds max(0.1 mm, 1.5 % of fitted radius).
    """
    try:
        import numpy as np
    except ImportError:
        return None

    arr = np.array(points, dtype=np.float64)
    x, y = arr[:, 0], arr[:, 1]
    A = np.column_stack([x, y, np.ones(len(x))])
    b_vec = -(x ** 2 + y ** 2)
    try:
        res, _, _, _ = np.linalg.lstsq(A, b_vec, rcond=None)
    except Exception:
        return None

    D, E, F = float(res[0]), float(res[1]), float(res[2])
    cx, cy = -D / 2.0, -E / 2.0
    r_sq = cx ** 2 + cy ** 2 - F
    if r_sq <= 0:
        return None
    r = math.sqrt(r_sq)

    dists = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
    max_dev = float(np.max(np.abs(dists - r)))
    tol = max(0.1, 0.015 * r)
    if max_dev > tol:
        return None

    return (cx, cy), r


def _fit_circles_from_polylines(
    visible: list[Polyline2D],
    hidden: list[Polyline2D],
) -> list[CircleRecord]:
    """Fit circles to approximately-closed polylines with ≥ 8 points.

    Processes both visible and hidden lists.  Only accepts fits where the
    max radial deviation is ≤ max(0.1 mm, 1.5 % of the fitted radius) so
    rounded-rectangle outlines are naturally rejected.
    """
    result: list[CircleRecord] = []
    for is_hidden, polylines in ((False, visible), (True, hidden)):
        for pl in polylines:
            pts = pl.points
            # Chained loops close exactly (snapped in _chain_polylines);
            # anything else is an arc or open chain — never a full circle.
            if len(pts) < 8 or not pl.is_closed:
                continue
            fit_pts = list(pts[:-1])  # drop duplicated closure point
            if len(fit_pts) < 8:
                continue
            fit = _fit_circle_kasa(fit_pts)
            if fit is None:
                continue
            center, radius = fit
            # Angular-coverage gate: a degenerate chain that doubles back on
            # itself is exactly closed and near-collinear — Kasa fits it to a
            # huge circle whose 1.5 %-of-radius tolerance swallows the error.
            # Real circle loops surround their center; collinear blobs hug a
            # narrow arc, leaving one giant angular gap.
            angles = sorted(
                math.atan2(p[1] - center[1], p[0] - center[0]) for p in fit_pts
            )
            gaps = [b - a for a, b in zip(angles, angles[1:])]
            gaps.append(angles[0] + 2.0 * math.pi - angles[-1])
            if max(gaps) > math.radians(75.0):
                continue
            result.append(CircleRecord(
                center=center,
                radius=radius,
                # Chained closed loops have exact closure (snapped); anything
                # merely near-closed is an arc, not a full circle.
                is_full_circle=pl.is_closed,
                hidden=is_hidden,
            ))
    return result


# ---------------------------------------------------------------------------
# FIX 4b — Mesh edge selection (feature edges + per-view silhouettes)
#
# Poly HLR on a sewn STL draws EVERY facet boundary of tessellated curved
# surfaces (dense "barcode" bands) and its OutLine*/TolAngular smoothing is
# not usable from pythonocc (outline compounds stay empty; smoothed edges
# migrate into HCompound).  So we classify edges ourselves in 3D:
#   feature edge    — dihedral angle between adjacent faces > 30° (or boundary)
#   silhouette edge — adjacent face normals straddle the view direction
# and keep only HLR output segments that lie on a wanted edge.  HLR is still
# the visibility oracle; this only selects WHICH edges appear.
# ---------------------------------------------------------------------------

_MESH_FEATURE_ANGLE_COS = math.cos(math.radians(30.0))
_MESH_MATCH_TOL = 0.05          # mm: HLR segment midpoint → wanted edge
_CHAIN_TOL = 1e-3               # mm grid for endpoint matching when chaining
# id(shape)-keyed cache of classified edges (evaluated once, reused per view)
_MESH_EDGE_CACHE: "dict[tuple, list]" = {}
_MESH_EDGE_CACHE_MAX = 4


def _face_normal(face) -> "tuple[float, float, float] | None":
    """Outward normal of a planar face (None for non-planar/failed)."""
    from OCC.Core.BRepAdaptor import BRepAdaptor_Surface
    from OCC.Core.GeomAbs import GeomAbs_Plane
    from OCC.Core.TopAbs import TopAbs_REVERSED

    try:
        surf = BRepAdaptor_Surface(face)
        if surf.GetType() != GeomAbs_Plane:
            return None
        d = surf.Plane().Axis().Direction()
        n = (d.X(), d.Y(), d.Z())
        if face.Orientation() == TopAbs_REVERSED:
            n = (-n[0], -n[1], -n[2])
        return n
    except Exception:
        return None


def _classify_mesh_edges(shape) -> list:
    """Return [(p1, p2, n1, n2)] for every straight topological edge.

    p1/p2 are 3D endpoints; n1/n2 the adjacent planar-face normals (n2 is
    None for boundary edges, n1 None when no normal could be computed).
    Cached by shape identity — classification is view-independent.
    """
    key = (id(shape), hash(shape))
    if key in _MESH_EDGE_CACHE:
        return _MESH_EDGE_CACHE[key]

    from OCC.Core.BRep import BRep_Tool
    from OCC.Core.TopAbs import TopAbs_EDGE, TopAbs_FACE
    from OCC.Core.TopExp import topexp
    from OCC.Core.TopoDS import topods
    from OCC.Core.TopTools import (
        TopTools_IndexedDataMapOfShapeListOfShape,
        TopTools_ListIteratorOfListOfShape,
    )

    amap = TopTools_IndexedDataMapOfShapeListOfShape()
    topexp.MapShapesAndAncestors(shape, TopAbs_EDGE, TopAbs_FACE, amap)

    normals: dict[int, "tuple | None"] = {}
    entries: list = []
    for idx in range(1, amap.Size() + 1):
        edge = topods.Edge(amap.FindKey(idx))
        try:
            v1 = topexp.FirstVertex(edge)
            v2 = topexp.LastVertex(edge)
            gp1, gp2 = BRep_Tool.Pnt(v1), BRep_Tool.Pnt(v2)
        except Exception:
            continue
        p1 = (gp1.X(), gp1.Y(), gp1.Z())
        p2 = (gp2.X(), gp2.Y(), gp2.Z())
        if p1 == p2:
            continue  # degenerate
        ns: list = []
        it = TopTools_ListIteratorOfListOfShape(amap.FindFromIndex(idx))
        while it.More() and len(ns) < 2:
            face = it.Value()
            fh = hash(face)
            if fh not in normals:
                normals[fh] = _face_normal(topods.Face(face))
            ns.append(normals[fh])
            it.Next()
        n1 = ns[0] if ns else None
        n2 = ns[1] if len(ns) > 1 else None
        entries.append((p1, p2, n1, n2))

    if len(_MESH_EDGE_CACHE) >= _MESH_EDGE_CACHE_MAX:
        _MESH_EDGE_CACHE.pop(next(iter(_MESH_EDGE_CACHE)))
    _MESH_EDGE_CACHE[key] = entries
    return entries


def _wanted_segments_2d(shape, ax2):
    """Project feature + silhouette edges for this view; (M, 4) ndarray or None."""
    try:
        import numpy as np
    except ImportError:
        return None

    edges = _classify_mesh_edges(shape)
    if not edges:
        return None

    d = ax2.Direction()
    dv = (d.X(), d.Y(), d.Z())
    xd, yd = ax2.XDirection(), ax2.YDirection()
    xv = (xd.X(), xd.Y(), xd.Z())
    yv = (yd.X(), yd.Y(), yd.Z())

    def dot(a, b):
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

    segs: list[tuple[float, float, float, float]] = []
    for p1, p2, n1, n2 in edges:
        if n1 is None or n2 is None:
            keep = True                                   # boundary/unknown
        elif dot(n1, n2) < _MESH_FEATURE_ANGLE_COS:
            keep = True                                   # sharp feature
        else:
            keep = dot(n1, dv) * dot(n2, dv) <= 1e-9      # silhouette
        if keep:
            segs.append((dot(p1, xv), dot(p1, yv), dot(p2, xv), dot(p2, yv)))
    if not segs:
        return None
    return np.asarray(segs, dtype=np.float64)


def _filter_polylines_to_wanted(
    polylines: list[Polyline2D], wanted, tol: float = _MESH_MATCH_TOL
) -> list[Polyline2D]:
    """Keep polylines whose midpoint lies within *tol* of a wanted segment."""
    if wanted is None or len(polylines) == 0:
        return polylines
    import numpy as np

    mids = np.array(
        [
            (
                (pl.points[0][0] + pl.points[-1][0]) / 2.0,
                (pl.points[0][1] + pl.points[-1][1]) / 2.0,
            )
            for pl in polylines
        ],
        dtype=np.float64,
    )
    A, B = wanted[:, :2], wanted[:, 2:]
    AB = B - A
    L2 = np.maximum((AB ** 2).sum(axis=1), 1e-12)

    keep = np.zeros(len(polylines), dtype=bool)
    tol2 = tol * tol
    for i0 in range(0, len(mids), 256):
        P = mids[i0:i0 + 256]
        best = np.full(len(P), np.inf)
        for j0 in range(0, len(A), 8192):
            a, ab, l2 = A[j0:j0 + 8192], AB[j0:j0 + 8192], L2[j0:j0 + 8192]
            diff = P[:, None, :] - a[None, :, :]
            t = np.clip((diff * ab[None]).sum(-1) / l2[None], 0.0, 1.0)
            proj = a[None] + t[..., None] * ab[None]
            d2 = ((P[:, None, :] - proj) ** 2).sum(-1)
            best = np.minimum(best, d2.min(axis=1))
        keep[i0:i0 + 256] = best <= tol2
    return [pl for pl, k in zip(polylines, keep) if k]


def _chain_polylines(
    polylines: list[Polyline2D], tol: float = _CHAIN_TOL
) -> list[Polyline2D]:
    """Merge polylines sharing endpoints into maximal chains.

    Chains stop at junctions (3+ polyline ends meeting).  Closed chains get
    their last point snapped onto the first so Polyline2D.is_closed holds.
    """
    from collections import defaultdict

    def key(p: Point2D):
        return (round(p[0] / tol), round(p[1] / tol))

    ends: dict = defaultdict(list)
    for i, pl in enumerate(polylines):
        if len(pl.points) >= 2:
            ends[key(pl.points[0])].append((i, 0))
            ends[key(pl.points[-1])].append((i, 1))

    used = [len(pl.points) < 2 for pl in polylines]
    out: list[Polyline2D] = []
    for i, pl in enumerate(polylines):
        if used[i]:
            continue
        used[i] = True
        chain = list(pl.points)

        def _next(node_key, exclude_used=used):
            cands = [(j, e) for (j, e) in ends[node_key] if not exclude_used[j]]
            return cands[0] if len(cands) == 1 else None

        # Extend tail until dead end / junction / closure
        while key(chain[0]) != key(chain[-1]):
            nxt = _next(key(chain[-1]))
            if nxt is None:
                break
            j, e = nxt
            pts = list(polylines[j].points) if e == 0 else list(reversed(polylines[j].points))
            used[j] = True
            chain.extend(pts[1:])
        # Extend head (only if not closed)
        while key(chain[0]) != key(chain[-1]):
            nxt = _next(key(chain[0]))
            if nxt is None:
                break
            j, e = nxt
            pts = list(polylines[j].points) if e == 1 else list(reversed(polylines[j].points))
            used[j] = True
            chain[0:0] = pts[:-1]

        if len(chain) > 2 and key(chain[0]) == key(chain[-1]):
            chain[-1] = chain[0]  # snap exact closure
        out.append(Polyline2D(points=chain))
    return out


def _dedup_circles(circles: list[CircleRecord]) -> list[CircleRecord]:
    """Deduplicate circles: two with center distance < 0.2 mm and radius
    delta < 0.2 mm are merged (non-hidden preferred over hidden)."""
    kept: list[CircleRecord] = []
    for c in circles:
        merged = False
        for i, k in enumerate(kept):
            d_center = math.hypot(c.center[0] - k.center[0], c.center[1] - k.center[1])
            if d_center < 0.2 and abs(c.radius - k.radius) < 0.2:
                if not c.hidden and k.hidden:
                    kept[i] = c  # prefer non-hidden
                merged = True
                break
        if not merged:
            kept.append(c)
    return kept


# ---------------------------------------------------------------------------
# P1.1 — single-view projection
# ---------------------------------------------------------------------------

def project_view(
    shape, view: ViewName, source_kind: str = "brep"
) -> ViewProjection:
    """Project *shape* into *view* using HLR.

    Parameters
    ----------
    shape:
        An OCC TopoDS_Shape (BREP or sewn mesh).
    view:
        Which standard view to project.
    source_kind:
        'brep' → exact HLRBRep_Algo.
        'mesh' → HLRBRep_PolyAlgo (falls back to exact if PolyAlgo fails).
    """
    ax2 = _make_ax2(view)
    deflection = _deflection_for(shape)

    if source_kind == "brep":
        to_shape = _run_exact_hlr(shape, ax2)
        use_poly = False
    else:
        # Mesh path: try PolyAlgo first
        to_shape = _run_poly_hlr(shape, ax2)
        if to_shape is None:
            # Fallback to exact HLR on the sewn/unified shape
            to_shape = _run_exact_hlr(shape, ax2)
            use_poly = False
        else:
            use_poly = True

    visible, hidden, circles = _collect_from_to_shape(to_shape, deflection, use_poly)

    # FIX 4: mesh sources — select feature/silhouette edges, chain the HLR
    # segment soup into polylines, then fit circles on closed chains so
    # session/STL drawings get diameter annotations.
    if source_kind == "mesh":
        wanted = _wanted_segments_2d(shape, ax2)
        filtered_visible = _filter_polylines_to_wanted(visible, wanted)
        # Safety: never blank a view because classification misfired.
        if filtered_visible or not visible:
            visible = filtered_visible
            hidden = _filter_polylines_to_wanted(hidden, wanted)
        visible = _chain_polylines(visible)
        hidden = _chain_polylines(hidden)
        fitted = _fit_circles_from_polylines(visible, hidden)
        circles = _dedup_circles(circles + fitted)

    bbox = _compute_bbox2d(visible + hidden)

    return ViewProjection(
        view=view,
        visible=visible,
        hidden=hidden,
        circles=circles,
        bbox=bbox,
        source_kind=source_kind,
    )


# ---------------------------------------------------------------------------
# P1.2 — mesh / STEP loaders
# ---------------------------------------------------------------------------

def load_solid_from_stl(path: str):
    """Load an STL file into an OCC solid.

    Steps
    -----
    1. Load via StlAPI_Reader.
    2. Decimate if > 50 000 triangles (requires fast-simplification).
    3. Sew with BRepBuilderAPI_Sewing(1e-3).
    4. Make solid from the largest shell.
    5. Unify coplanar faces/edges with ShapeUpgrade_UnifySameDomain.
    """
    import os
    import tempfile

    import trimesh
    from OCC.Core.BRepBuilderAPI import (
        BRepBuilderAPI_MakeSolid,
        BRepBuilderAPI_Sewing,
    )
    from OCC.Core.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
    from OCC.Core.StlAPI import StlAPI_Reader, StlAPI_Writer
    from OCC.Core.TopoDS import TopoDS_Shape, topods
    from OCC.Core.TopAbs import TopAbs_SHELL
    from OCC.Core.TopExp import TopExp_Explorer

    if not os.path.exists(path):
        raise FileNotFoundError(f"STL not found: {path}")

    # --- Decimation guard ---
    mesh = trimesh.load(path, force="mesh")
    if len(mesh.faces) > _STL_DECIMATE_LIMIT:
        mesh = mesh.simplify_quadric_decimation(face_count=_STL_DECIMATE_LIMIT)
        tmp = tempfile.NamedTemporaryFile(suffix=".stl", delete=False)
        mesh.export(tmp.name)
        path = tmp.name

    # --- Read the (possibly decimated) STL ---
    reader = StlAPI_Reader()
    raw_shape = TopoDS_Shape()
    reader.Read(raw_shape, path)

    if raw_shape.IsNull():
        raise ValueError(f"StlAPI_Reader returned null shape for: {path}")

    # --- Sewing (mirrors cadquery_replay.py:convert_stl_to_step) ---
    sewing = BRepBuilderAPI_Sewing(1e-3)
    sewing.Add(raw_shape)
    sewing.Perform()
    sewn = sewing.SewedShape()

    final_shape = sewn
    try:
        explorer = TopExp_Explorer(sewn, TopAbs_SHELL)
        if explorer.More():
            shell = topods.Shell(explorer.Current())
            solid_maker = BRepBuilderAPI_MakeSolid(shell)
            if solid_maker.IsDone():
                final_shape = solid_maker.Solid()
    except Exception:
        pass  # keep sewn shell if solid fails

    # --- Unify coplanar faces/edges ---
    try:
        unifier = ShapeUpgrade_UnifySameDomain(final_shape, True, True)
        unifier.Build()
        final_shape = unifier.Shape()
    except Exception:
        pass  # keep the shape without unification on failure

    return final_shape


def load_shape_from_step(path: str):
    """Load a STEP file and return the OCC shape.

    Mirrors viewer_service.py:_load_step_shape (lines 58-65).
    """
    import os

    from OCC.Core.STEPControl import STEPControl_Reader

    if not os.path.exists(path):
        raise FileNotFoundError(f"STEP not found: {path}")

    reader = STEPControl_Reader()
    status = reader.ReadFile(path)
    if status != 1:
        raise ValueError(f"STEPControl_Reader failed (status={status}): {path}")
    reader.TransferRoots()
    return reader.OneShape()


# ---------------------------------------------------------------------------
# P1.3 — multi-view projection
# ---------------------------------------------------------------------------

def project_part(
    shape,
    views: Optional[list[ViewName]] = None,
    source_kind: str = "brep",
) -> PartProjection:
    """Project *shape* into all requested views and compute 3-D bbox.

    Parameters
    ----------
    shape:
        An OCC TopoDS_Shape.
    views:
        Views to project.  Defaults to [FRONT, TOP, RIGHT, ISO].
    source_kind:
        'brep' or 'mesh' – forwarded to project_view().
    """
    from OCC.Core.Bnd import Bnd_Box
    from OCC.Core.BRepBndLib import brepbndlib

    if views is None:
        views = _DEFAULT_VIEWS

    projected_views = [project_view(shape, v, source_kind) for v in views]

    # 3-D bounding box
    b = Bnd_Box()
    brepbndlib.Add(shape, b)
    xmin, ymin, zmin, xmax, ymax, zmax = b.Get()
    bbox3d = (xmin, ymin, zmin, xmax, ymax, zmax)

    return PartProjection(
        views=projected_views,
        bbox3d=bbox3d,
        source_kind=source_kind,
    )
