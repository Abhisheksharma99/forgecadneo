"""
CadQuery Replay - Convert Intent/SCAD to STEP

This implements the STEP export strategy from Fix_agents_and_3d_models.txt:
- You CAN'T convert STL → STEP reliably (mesh → B-Rep is lossy)
- You CAN replay intent in a CAD kernel to get B-Rep

The approach:
1. Parse OpenSCAD code or use Intent directly
2. Replay operations using pythonOCC/CadQuery
3. Export as STEP with proper B-Rep geometry
"""

import re
import tempfile
import uuid
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple
import math


def replay_intent_to_step(intent: Dict[str, Any]) -> str:
    """
    Replay CAD intent to generate STEP file using pythonOCC.

    This is the CORRECT way to get STEP files:
    - Replays the same operations in a B-Rep kernel
    - Produces exact mathematical surfaces
    - Industry-standard STEP output

    Args:
        intent: CAD Intent dictionary

    Returns:
        Path to generated STEP file
    """
    try:
        from OCC.Core.gp import gp_Pnt, gp_Dir, gp_Ax2, gp_Vec
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
        from OCC.Core.TopoDS import TopoDS_Shape
        from app.exporters.step_exporter import export_step
    except ImportError:
        raise ImportError(
            "pythonOCC not installed. Install with: conda install -c conda-forge pythonocc-core"
        )

    # Parse intent
    base_sketch = intent.get("base_sketch", {})
    operations = intent.get("operations", [])

    # Build base shape
    shape = _build_base_shape_occ(base_sketch, operations)

    # Apply operations
    for op in operations:
        op_type = op.get("op")

        if op_type in ("cut_hole", "through_hole"):
            shape = _apply_hole_occ(shape, op, base_sketch)

        elif op_type == "cut_extrude":
            shape = _apply_cut_extrude_occ(shape, op)

        # Fillets/chamfers would require edge selection which is complex
        # For now, skip these in STEP export

    # Export to STEP
    output_dir = Path(tempfile.gettempdir()) / "cadquery_exports"
    output_dir.mkdir(exist_ok=True)

    step_path = output_dir / f"{uuid.uuid4()}.step"
    export_step(shape, str(step_path), intent.get("name", "part"))

    return str(step_path)


def _build_base_shape_occ(base_sketch: Dict, operations: List[Dict]):
    """Build the base 3D shape from sketch + first extrude operation."""
    from OCC.Core.gp import gp_Pnt, gp_Dir, gp_Ax2
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakePrism
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakeFace
    from OCC.Core.gp import gp_Vec

    sketch_type = base_sketch.get("type", "rectangle")

    # Find first extrude operation to get depth
    depth = 50.0  # Default
    for op in operations:
        if op.get("op") == "extrude":
            depth = op.get("depth", 50.0)
            break
        elif op.get("op") == "revolve":
            # Handle revolve separately
            return _build_revolved_shape_occ(base_sketch, op)

    if sketch_type == "rectangle":
        width = base_sketch.get("width", 100)
        height = base_sketch.get("height", 50)
        return BRepPrimAPI_MakeBox(width, height, depth).Shape()

    elif sketch_type == "circle":
        diameter = base_sketch.get("diameter", 50)
        radius = diameter / 2
        return BRepPrimAPI_MakeCylinder(radius, depth).Shape()

    elif sketch_type == "polygon":
        # Build polygon face and extrude
        points = base_sketch.get("points", [])
        if len(points) < 3:
            return BRepPrimAPI_MakeBox(100, 50, depth).Shape()

        # Create edges
        from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakePolygon
        polygon = BRepBuilderAPI_MakePolygon()
        for p in points:
            polygon.Add(gp_Pnt(p.get("x", 0), p.get("y", 0), 0))
        polygon.Close()

        wire = polygon.Wire()
        face = BRepBuilderAPI_MakeFace(wire).Face()
        prism = BRepPrimAPI_MakePrism(face, gp_Vec(0, 0, depth))
        return prism.Shape()

    # Default fallback
    return BRepPrimAPI_MakeBox(100, 50, depth).Shape()


def _build_revolved_shape_occ(base_sketch: Dict, revolve_op: Dict):
    """Build revolved shape for axisymmetric parts."""
    from OCC.Core.gp import gp_Pnt, gp_Dir, gp_Ax1
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeRevol
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace

    points = base_sketch.get("points", [])
    if len(points) < 3:
        # Fallback to cylinder
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
        return BRepPrimAPI_MakeCylinder(25, 100).Shape()

    # Create profile
    polygon = BRepBuilderAPI_MakePolygon()
    for p in points:
        polygon.Add(gp_Pnt(p.get("x", 0), p.get("y", 0), 0))
    polygon.Close()

    wire = polygon.Wire()
    face = BRepBuilderAPI_MakeFace(wire).Face()

    # Determine axis
    axis_str = revolve_op.get("axis", "Y")
    if axis_str == "X":
        axis = gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(1, 0, 0))
    elif axis_str == "Z":
        axis = gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1))
    else:  # Y
        axis = gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 1, 0))

    angle = revolve_op.get("angle", 360)
    angle_rad = math.radians(angle)

    revol = BRepPrimAPI_MakeRevol(face, axis, angle_rad)
    return revol.Shape()


def _apply_hole_occ(base_shape, hole_op: Dict, base_sketch: Dict):
    """Apply hole cut operation."""
    from OCC.Core.gp import gp_Pnt, gp_Dir, gp_Ax2
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
    from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut

    diameter = hole_op.get("diameter", 10)
    position = hole_op.get("position", {"x": 0, "y": 0})
    through = hole_op.get("through", True)

    # Get depth for through holes
    if through:
        # Use a large value that exceeds part height
        depth = 1000
    else:
        depth = hole_op.get("depth", 50)

    # Create cylinder at position
    from OCC.Core.gp import gp_Trsf
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform

    # Position cylinder
    pos_x = position.get("x", 0)
    pos_y = position.get("y", 0)

    ax2 = gp_Ax2(gp_Pnt(pos_x, pos_y, -500 if through else 0), gp_Dir(0, 0, 1))
    tool = BRepPrimAPI_MakeCylinder(ax2, diameter / 2, depth).Shape()

    # Cut
    cut = BRepAlgoAPI_Cut(base_shape, tool)
    if cut.IsDone():
        return cut.Shape()

    return base_shape


def _apply_cut_extrude_occ(base_shape, cut_op: Dict):
    """Apply cut extrude operation."""
    from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut

    # Build the cut tool shape
    sketch = cut_op.get("sketch", {})
    position = cut_op.get("position", {"x": 0, "y": 0, "z": 0})
    depth = cut_op.get("depth", 50)

    # Create tool shape
    tool = _build_base_shape_occ(sketch, [{"op": "extrude", "depth": depth}])

    # Transform to position
    from OCC.Core.gp import gp_Trsf, gp_Vec
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform

    trsf = gp_Trsf()
    trsf.SetTranslation(gp_Vec(
        position.get("x", 0),
        position.get("y", 0),
        position.get("z", 0)
    ))
    transformed = BRepBuilderAPI_Transform(tool, trsf).Shape()

    # Cut
    cut = BRepAlgoAPI_Cut(base_shape, transformed)
    if cut.IsDone():
        return cut.Shape()

    return base_shape


def convert_scad_to_step(scad_code: str) -> str:
    """
    Convert OpenSCAD code to STEP by parsing and replaying.

    This is a best-effort conversion. Complex OpenSCAD features
    may not translate perfectly.

    Args:
        scad_code: OpenSCAD source code

    Returns:
        Path to generated STEP file
    """
    # Parse SCAD code to extract operations
    intent = _parse_scad_to_intent(scad_code)

    # Replay in pythonOCC
    return replay_intent_to_step(intent)


def _parse_scad_to_intent(scad_code: str) -> Dict[str, Any]:
    """
    Parse OpenSCAD code to extract intent.

    This handles:
    - cube/cylinder primitives
    - difference() with holes
    - for loops with hole patterns
    - linear_extrude with polygon
    - translate/rotate transformations

    Complex cases (modules, conditionals) are best-effort.
    """
    intent = {
        "name": "parsed_part",
        "base_sketch": {"type": "rectangle", "width": 100, "height": 50},
        "operations": [{"op": "extrude", "depth": 20}]
    }

    # Extract variable assignments (including arrays)
    vars = {}
    var_pattern = r"(\w+)\s*=\s*([^;]+);"
    for match in re.finditer(var_pattern, scad_code):
        name = match.group(1)
        value_str = match.group(2).strip()
        # Handle arrays
        if value_str.startswith("[") and value_str.endswith("]"):
            try:
                # Parse simple numeric arrays
                inner = value_str[1:-1]
                vars[name] = [float(x.strip()) for x in inner.split(",") if x.strip()]
            except:
                vars[name] = value_str
        else:
            try:
                vars[name] = float(value_str)
            except:
                vars[name] = value_str

    print(f"[SCAD Parser] Extracted variables: {list(vars.keys())}")

    # Look for cube
    cube_match = re.search(r"cube\s*\(\s*\[([^]]+)\]", scad_code)
    if cube_match:
        dims = cube_match.group(1).split(",")
        if len(dims) >= 3:
            intent["base_sketch"] = {
                "type": "rectangle",
                "width": _resolve_value(dims[0].strip(), vars),
                "height": _resolve_value(dims[1].strip(), vars)
            }
            intent["operations"] = [{
                "op": "extrude",
                "depth": _resolve_value(dims[2].strip(), vars)
            }]

    # Look for cylinder (main body)
    # Match first cylinder outside of translate (likely the main body)
    if "difference()" in scad_code:
        # Inside difference, first shape is the body
        diff_match = re.search(r"difference\s*\(\s*\)\s*\{[^}]*?(cylinder\s*\([^)]+\))", scad_code, re.DOTALL)
        if diff_match:
            cyl_str = diff_match.group(1)
            d_match = re.search(r"d\s*=\s*([^,)\s]+)", cyl_str)
            h_match = re.search(r"h\s*=\s*([^,)\s]+)", cyl_str)
            if d_match:
                diameter = _resolve_value(d_match.group(1), vars)
                height = _resolve_value(h_match.group(1), vars) if h_match else 50
                intent["base_sketch"] = {"type": "circle", "diameter": diameter}
                intent["operations"] = [{"op": "extrude", "depth": height}]
    else:
        # No difference, look for standalone cylinder
        cyl_match = re.search(r"cylinder\s*\([^)]*d\s*=\s*([^,)\s]+)", scad_code)
        if cyl_match:
            diameter = _resolve_value(cyl_match.group(1), vars)
            h_match = re.search(r"cylinder\s*\([^)]*h\s*=\s*([^,)\s]+)", scad_code)
            height = _resolve_value(h_match.group(1), vars) if h_match else 50
            intent["base_sketch"] = {"type": "circle", "diameter": diameter}
            intent["operations"] = [{"op": "extrude", "depth": height}]

    # Look for linear_extrude with polygon
    extrude_match = re.search(r"linear_extrude\s*\([^)]*height\s*=\s*([^,)\s]+)[^)]*\)\s*polygon\s*\(\s*points\s*=\s*\[\s*(\[[^\]]+\](?:\s*,\s*\[[^\]]+\])*)\s*\]", scad_code)
    if extrude_match:
        height = _resolve_value(extrude_match.group(1), vars)
        points_str = extrude_match.group(2)
        # Parse points
        points = []
        for pt_match in re.finditer(r"\[\s*([^,\]]+)\s*,\s*([^,\]]+)\s*\]", points_str):
            x = _resolve_value(pt_match.group(1), vars)
            y = _resolve_value(pt_match.group(2), vars)
            points.append({"x": x, "y": y})

        if points:
            intent["base_sketch"] = {"type": "polygon", "points": points}
            intent["operations"] = [{"op": "extrude", "depth": height}]

    # Look for holes - both simple and in for loops
    if "difference()" in scad_code:
        # Simple holes with translate
        hole_pattern = r"translate\s*\(\s*\[([^]]+)\]\s*\)\s*(?:(?:#|%)\s*)?cylinder\s*\([^)]*d\s*=\s*([^,)\s]+)"
        for match in re.finditer(hole_pattern, scad_code):
            pos = match.group(1).split(",")
            diameter = _resolve_value(match.group(2), vars)
            if len(pos) >= 2:
                intent["operations"].append({
                    "op": "cut_hole",
                    "diameter": diameter,
                    "position": {
                        "x": _resolve_value(pos[0].strip(), vars),
                        "y": _resolve_value(pos[1].strip(), vars)
                    },
                    "through": True
                })

        # For loop holes - extract positions from for loop
        for_hole_pattern = r"for\s*\(\s*\w+\s*=\s*\[([^\]]+)\]\s*\)\s*(?:for\s*\(\s*\w+\s*=\s*\[([^\]]+)\]\s*\))?\s*translate"
        for_match = re.search(for_hole_pattern, scad_code)
        if for_match:
            x_values = [_resolve_value(x.strip(), vars) for x in for_match.group(1).split(",")]
            y_values = []
            if for_match.group(2):
                y_values = [_resolve_value(y.strip(), vars) for y in for_match.group(2).split(",")]
            else:
                y_values = [0]

            # Find the hole diameter in the for loop
            for_block_match = re.search(r"for\s*\([^)]+\)[^{]*\{([^}]+)\}", scad_code, re.DOTALL)
            if for_block_match:
                block = for_block_match.group(1)
                d_match = re.search(r"cylinder\s*\([^)]*d\s*=\s*([^,)\s]+)", block)
                if d_match:
                    hole_diameter = _resolve_value(d_match.group(1), vars)

                    # Generate all hole positions
                    for x in x_values:
                        for y in y_values:
                            intent["operations"].append({
                                "op": "cut_hole",
                                "diameter": hole_diameter,
                                "position": {"x": x, "y": y},
                                "through": True
                            })

    # Look for rotate_extrude (for revolved parts)
    if "rotate_extrude(" in scad_code:
        # Find the profile polygon
        rotate_match = re.search(r"rotate_extrude\s*\([^)]*\)\s*polygon\s*\(\s*points\s*=\s*\[\s*(\[[^\]]+\](?:\s*,\s*\[[^\]]+\])*)\s*\]", scad_code)
        if rotate_match:
            points_str = rotate_match.group(1)
            points = []
            for pt_match in re.finditer(r"\[\s*([^,\]]+)\s*,\s*([^,\]]+)\s*\]", points_str):
                x = _resolve_value(pt_match.group(1), vars)
                y = _resolve_value(pt_match.group(2), vars)
                points.append({"x": x, "y": y})

            if points:
                intent["base_sketch"] = {"type": "polygon", "points": points}
                intent["operations"] = [{"op": "revolve", "axis": "Y", "angle": 360}]

    print(f"[SCAD Parser] Parsed intent: base={intent['base_sketch']['type']}, ops={len(intent['operations'])}")
    return intent


def _resolve_value(value_str: str, vars: Dict[str, Any]) -> float:
    """Resolve a value string, looking up variables if needed."""
    value_str = value_str.strip()

    # Direct number
    try:
        return float(value_str)
    except ValueError:
        pass

    # Variable lookup
    if value_str in vars:
        val = vars[value_str]
        return float(val) if isinstance(val, (int, float)) else 50.0

    # Expression (simple math)
    try:
        # Replace variables in expression
        expr = value_str
        for name, val in vars.items():
            if isinstance(val, (int, float)):
                expr = re.sub(r'\b' + name + r'\b', str(val), expr)
        return float(eval(expr))
    except:
        pass

    return 50.0  # Default fallback
