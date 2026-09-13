"""
Offset-geometry worker, executed by the FreeCAD interpreter.

This file is NOT imported by the application. It runs as a subprocess under the
separate `forgecam` conda environment, because FreeCAD pulls in its own OCCT
build which would collide with the pythonocc-core pinning the STEP exporter
depends on. Keeping it at arm's length also keeps FreeCAD's LGPL code in its
own process rather than linked into the service.

Protocol: a JSON request on stdin, a JSON response on stdout.

  request  {"profiles": [[[x, y], ...], ...],
            "requests": [{"profile": 0, "kind": "pocket"|"contour",
                          "tool_radius": 3.0, "stepover": 2.4,
                          "side": "inside"|"outside", "allowance": 0.0}]}

  response {"ok": true, "results": [{"loops": [[[x, y], ...], ...]}]}

All lengths are millimetres. Loops come back outermost-first for a pocket, so
the caller can cut from the wall inwards, and are closed (last point repeats
the first).
"""
import json
import sys

# Guard rail: a degenerate offset can otherwise spin forever.
MAX_OFFSET_PASSES = 400
# Wire discretisation chord tolerance in mm — finer than any mill resolves.
DEFLECTION = 0.01


def _wire(FreeCAD, Part, points):
    """Closed polygon wire from a list of [x, y] points."""
    vecs = [FreeCAD.Vector(float(x), float(y), 0.0) for x, y in points]
    if vecs[0] != vecs[-1]:
        vecs.append(vecs[0])
    # Drop consecutive duplicates: makePolygon rejects zero-length edges.
    cleaned = [vecs[0]]
    for v in vecs[1:]:
        if (v - cleaned[-1]).Length > 1e-7:
            cleaned.append(v)
    if len(cleaned) < 4:
        raise ValueError("Profile needs at least three distinct points")
    if (cleaned[0] - cleaned[-1]).Length > 1e-7:
        cleaned.append(cleaned[0])
    return Part.makePolygon(cleaned)


def _offset_wires(Path, wire, offset):
    """Wires of `wire` offset by `offset` mm (negative shrinks), or []."""
    area = Path.Area()
    area.add(wire)
    area.setParams(Offset=float(offset))
    shape = area.getShape()
    return list(shape.Wires) if shape and shape.Wires else []


def _points(wire):
    pts = [[round(v.x, 5), round(v.y, 5)] for v in wire.discretize(Deflection=DEFLECTION)]
    if pts and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def _contour(Path, wire, tool_radius, side, allowance):
    """A single cutter-compensated pass around a profile."""
    sign = -1.0 if side == "inside" else 1.0
    offset = sign * (tool_radius + allowance)
    return [_points(w) for w in _offset_wires(Path, wire, offset)]


def _pocket(Path, wire, tool_radius, stepover, allowance):
    """Concentric clearing from the wall inwards until nothing is left."""
    if stepover <= 0:
        raise ValueError("stepover must be positive")
    loops = []
    offset = -(tool_radius + allowance)
    for _ in range(MAX_OFFSET_PASSES):
        wires = _offset_wires(Path, wire, offset)
        if not wires:
            break
        loops.extend(_points(w) for w in wires)
        offset -= stepover
    return loops


def run(request):
    import FreeCAD
    import Part
    import Path

    wires = [_wire(FreeCAD, Part, p) for p in request["profiles"]]
    results = []
    for req in request.get("requests", []):
        wire = wires[int(req["profile"])]
        radius = float(req["tool_radius"])
        allowance = float(req.get("allowance", 0.0))
        kind = req.get("kind", "contour")
        if kind == "pocket":
            loops = _pocket(Path, wire, radius, float(req.get("stepover", radius)), allowance)
        elif kind == "contour":
            loops = _contour(Path, wire, radius, req.get("side", "outside"), allowance)
        else:
            raise ValueError("kind must be 'pocket' or 'contour', got %r" % kind)
        results.append({"loops": loops})
    return {"ok": True, "results": results}


def main():
    try:
        request = json.loads(sys.stdin.read())
        sys.stdout.write(json.dumps(run(request)))
    except Exception as exc:  # reported to the caller, never a bare traceback
        sys.stdout.write(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
