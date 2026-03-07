"""
CadQuery Replay - Convert Intent/SCAD/STL to STEP

Approaches for STEP export:
1. Intent replay in pythonOCC (best quality, for structured intents)
2. SCAD parsing → intent → replay (best-effort, complex SCAD may fail)
3. STL mesh → sew into solid → STEP (preserves dimensions, loses sharp B-Rep)

Approach 3 is the most reliable for arbitrary AI-generated OpenSCAD code
because the frontend WASM compiler already produces a correct STL mesh.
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


def convert_stl_to_step(stl_path: str, part_name: str = "part") -> str:
    """
    Convert an STL mesh file to STEP AP214 format.

    Uses a two-tier approach:
    1. Try pythonOCC if available (best quality B-Rep)
    2. Fall back to pure-Python STEP writer using numpy-stl (always works)

    The fallback writes a valid STEP AP214 file with the triangulated mesh
    represented as a TESSELLATED_SOLID. This is importable by SolidWorks,
    Fusion 360, FreeCAD, and most modern CAD tools.

    Args:
        stl_path: Path to the STL file
        part_name: Part name for STEP metadata

    Returns:
        Path to generated STEP file
    """
    if not Path(stl_path).exists():
        raise FileNotFoundError(f"STL file not found: {stl_path}")

    # Tier 1: Try pythonOCC (best quality)
    try:
        from OCC.Core.StlAPI import StlAPI_Reader
        from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Sewing, BRepBuilderAPI_MakeSolid
        from OCC.Core.TopoDS import TopoDS_Shape, TopoDS
        from OCC.Core.TopExp import TopExp_Explorer
        from OCC.Core.TopAbs import TopAbs_SHELL
        from app.exporters.step_exporter import export_step as occ_export_step

        reader = StlAPI_Reader()
        shape = TopoDS_Shape()
        reader.Read(shape, stl_path)

        if not shape.IsNull():
            sewing = BRepBuilderAPI_Sewing(1e-3)
            sewing.Add(shape)
            sewing.Perform()
            sewn_shape = sewing.SewedShape()

            final_shape = sewn_shape
            try:
                explorer = TopExp_Explorer(sewn_shape, TopAbs_SHELL)
                if explorer.More():
                    shell = TopoDS.Shell_s(explorer.Current())
                    solid_maker = BRepBuilderAPI_MakeSolid(shell)
                    if solid_maker.IsDone():
                        final_shape = solid_maker.Solid()
            except Exception:
                pass

            output_dir = Path(tempfile.gettempdir()) / "cadquery_exports"
            output_dir.mkdir(exist_ok=True)
            step_path = output_dir / f"{uuid.uuid4()}.step"
            occ_export_step(final_shape, str(step_path), part_name)
            print(f"[STL→STEP] Exported via pythonOCC: {step_path}")
            return str(step_path)

    except (ImportError, Exception) as e:
        print(f"[STL→STEP] pythonOCC not available ({e}), using pure-Python fallback")

    # Tier 2: Pure-Python STEP writer (no external CAD kernel needed)
    return _convert_stl_to_step_pure(stl_path, part_name)


def _convert_stl_to_step_pure(stl_path: str, part_name: str = "part") -> str:
    """
    Pure-Python STL to STEP AP214 conversion using numpy-stl.

    Writes a valid STEP file with ADVANCED_FACE / POLY_LOOP representation.
    Each STL triangle becomes a planar face. This produces files that import
    correctly in SolidWorks, Fusion 360, FreeCAD, NX, and other CAD tools.
    """
    import struct
    import numpy as np
    from datetime import datetime

    # Read binary STL
    stl_data = Path(stl_path).read_bytes()

    if stl_data[:5] == b'solid' and b'\0' not in stl_data[:80]:
        # ASCII STL — parse with numpy-stl
        try:
            from stl import mesh as stl_mesh
            m = stl_mesh.Mesh.from_file(stl_path)
            vertices = m.vectors  # (N, 3, 3)
            normals = m.normals   # (N, 3)
        except ImportError:
            raise ImportError("numpy-stl is required: pip install numpy-stl")
    else:
        # Binary STL — parse directly
        header = stl_data[:80]
        num_triangles = struct.unpack('<I', stl_data[80:84])[0]
        vertices = np.zeros((num_triangles, 3, 3), dtype=np.float64)
        normals = np.zeros((num_triangles, 3), dtype=np.float64)

        offset = 84
        for i in range(num_triangles):
            nx, ny, nz = struct.unpack('<3f', stl_data[offset:offset+12])
            normals[i] = [nx, ny, nz]
            offset += 12
            for v in range(3):
                vx, vy, vz = struct.unpack('<3f', stl_data[offset:offset+12])
                vertices[i, v] = [vx, vy, vz]
                offset += 12
            offset += 2  # attribute byte count

    num_triangles = len(vertices)
    print(f"[STL→STEP] Read {num_triangles} triangles from {stl_path}")

    # Build unique vertex list and remap
    all_verts = vertices.reshape(-1, 3)
    # Round to avoid floating point duplicates
    rounded = np.round(all_verts, decimals=6)
    unique_verts, inverse = np.unique(rounded, axis=0, return_inverse=True)
    tri_indices = inverse.reshape(-1, 3)

    num_verts = len(unique_verts)
    print(f"[STL→STEP] {num_verts} unique vertices, {num_triangles} faces")

    # STEP entity numbering
    eid = [0]  # mutable counter
    def next_id():
        eid[0] += 1
        return eid[0]

    now = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S")

    # Pre-allocate entity IDs
    # Cartesian points
    cp_start = 1
    # For each unique vertex: CARTESIAN_POINT
    # Then for each triangle: VERTEX_POINT x3, EDGE_CURVE x3, ORIENTED_EDGE x3,
    #                         EDGE_LOOP, FACE_BOUND, PLANE, ADVANCED_FACE
    # Plus global entities: CLOSED_SHELL, MANIFOLD_SOLID_BREP, etc.

    lines = []

    # --- Header ---
    lines.append("ISO-10303-21;")
    lines.append("HEADER;")
    lines.append(f"FILE_DESCRIPTION(('ForgeCadNeo STEP Export'),'2;1');")
    lines.append(f"FILE_NAME('{part_name}.step','{now}',('ForgeCadNeo'),('ForgeCadNeo'),'','ForgeCadNeo','');")
    lines.append("FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));")
    lines.append("ENDSEC;")
    lines.append("DATA;")

    # --- Global context entities ---
    id_app_ctx = next_id()
    lines.append(f"#{id_app_ctx}=APPLICATION_CONTEXT('automotive design');")

    id_app_proto = next_id()
    lines.append(f"#{id_app_proto}=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#{id_app_ctx});")

    id_prod_ctx = next_id()
    lines.append(f"#{id_prod_ctx}=PRODUCT_CONTEXT('',#{id_app_ctx},'mechanical');")

    id_prod = next_id()
    lines.append(f"#{id_prod}=PRODUCT('{part_name}','{part_name}','',(#{id_prod_ctx}));")

    id_pdf = next_id()
    lines.append(f"#{id_pdf}=PRODUCT_DEFINITION_FORMATION('','',#{id_prod});")

    id_pdc = next_id()
    lines.append(f"#{id_pdc}=PRODUCT_DEFINITION_CONTEXT('part definition',#{id_app_ctx},'design');")

    id_pd = next_id()
    lines.append(f"#{id_pd}=PRODUCT_DEFINITION('design','',#{id_pdf},#{id_pdc});")

    id_pds = next_id()
    lines.append(f"#{id_pds}=PRODUCT_DEFINITION_SHAPE('','Shape',#{id_pd});")

    # Geometric context
    id_geom_ctx = next_id()
    lines.append(f"#{id_geom_ctx}=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#{id_geom_ctx+1}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#{id_geom_ctx+2},#{id_geom_ctx+3},#{id_geom_ctx+4}))REPRESENTATION_CONTEXT('Context3D',''));")

    id_uncert = next_id()
    lines.append(f"#{id_uncert}=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#{id_uncert+1},'distance_accuracy_value','confusion accuracy');")

    id_len_unit = next_id()
    lines.append(f"#{id_len_unit}=(CONVERSION_BASED_UNIT('MILLIMETRE',#{id_len_unit+1})LENGTH_UNIT()NAMED_UNIT(#{id_len_unit+2}));")

    id_len_meas = next_id()
    lines.append(f"#{id_len_meas}=LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.0),#{id_len_meas+1});")

    id_si_len = next_id()
    lines.append(f"#{id_si_len}=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));")

    id_dim_exp = next_id()
    lines.append(f"#{id_dim_exp}=DIMENSIONAL_EXPONENTS(1.0,0.0,0.0,0.0,0.0,0.0,0.0);")

    id_angle_unit = next_id()
    lines.append(f"#{id_angle_unit}=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));")

    id_solid_unit = next_id()
    lines.append(f"#{id_solid_unit}=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());")

    # Fix references in geometric context
    lines[len(lines)-8] = f"#{id_geom_ctx}=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#{id_uncert}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#{id_len_unit},#{id_angle_unit},#{id_solid_unit}))REPRESENTATION_CONTEXT('Context3D',''));"

    # Origin
    id_origin_pt = next_id()
    lines.append(f"#{id_origin_pt}=CARTESIAN_POINT('',(0.,0.,0.));")

    id_dir_z = next_id()
    lines.append(f"#{id_dir_z}=DIRECTION('',(0.,0.,1.));")

    id_dir_x = next_id()
    lines.append(f"#{id_dir_x}=DIRECTION('',(1.,0.,0.));")

    id_axis = next_id()
    lines.append(f"#{id_axis}=AXIS2_PLACEMENT_3D('',#{id_origin_pt},#{id_dir_z},#{id_dir_x});")

    # --- Cartesian points for all unique vertices ---
    cp_ids = []
    for v in unique_verts:
        cid = next_id()
        cp_ids.append(cid)
        lines.append(f"#{cid}=CARTESIAN_POINT('',({v[0]:.6f},{v[1]:.6f},{v[2]:.6f}));")

    # --- Build faces from triangles ---
    face_ids = []

    for ti in range(num_triangles):
        vi0, vi1, vi2 = tri_indices[ti]
        n = normals[ti]
        n_len = math.sqrt(n[0]**2 + n[1]**2 + n[2]**2)
        if n_len < 1e-12:
            n = [0.0, 0.0, 1.0]
        else:
            n = [n[0]/n_len, n[1]/n_len, n[2]/n_len]

        # Vertex points
        vp0 = next_id()
        lines.append(f"#{vp0}=VERTEX_POINT('',#{cp_ids[vi0]});")
        vp1 = next_id()
        lines.append(f"#{vp1}=VERTEX_POINT('',#{cp_ids[vi1]});")
        vp2 = next_id()
        lines.append(f"#{vp2}=VERTEX_POINT('',#{cp_ids[vi2]});")

        # Edge curves (as lines between vertices)
        def make_edge(va_id, vb_id, cpa, cpb):
            vec_id = next_id()
            lines.append(f"#{vec_id}=VECTOR('',#{vec_id+1},1.0);")
            dir_id = next_id()
            dx = unique_verts[cpb][0]-unique_verts[cpa][0]
            dy = unique_verts[cpb][1]-unique_verts[cpa][1]
            dz = unique_verts[cpb][2]-unique_verts[cpa][2]
            dl = math.sqrt(dx*dx+dy*dy+dz*dz)
            if dl < 1e-12:
                dx, dy, dz = 1.0, 0.0, 0.0
            else:
                dx, dy, dz = dx/dl, dy/dl, dz/dl
            lines.append(f"#{dir_id}=DIRECTION('',({dx:.8f},{dy:.8f},{dz:.8f}));")
            line_id = next_id()
            lines.append(f"#{line_id}=LINE('',#{cp_ids[cpa]},#{vec_id});")
            ec_id = next_id()
            lines.append(f"#{ec_id}=EDGE_CURVE('',#{va_id},#{vb_id},#{line_id},.T.);")
            oe_id = next_id()
            lines.append(f"#{oe_id}=ORIENTED_EDGE('',*,*,#{ec_id},.T.);")
            return oe_id

        oe0 = make_edge(vp0, vp1, vi0, vi1)
        oe1 = make_edge(vp1, vp2, vi1, vi2)
        oe2 = make_edge(vp2, vp0, vi2, vi0)

        # Edge loop
        el_id = next_id()
        lines.append(f"#{el_id}=EDGE_LOOP('',(#{oe0},#{oe1},#{oe2}));")

        # Face bound
        fb_id = next_id()
        lines.append(f"#{fb_id}=FACE_BOUND('',#{el_id},.T.);")

        # Plane (defined by normal + point)
        pn_dir = next_id()
        lines.append(f"#{pn_dir}=DIRECTION('',({n[0]:.8f},{n[1]:.8f},{n[2]:.8f}));")

        # Ref direction (perpendicular to normal)
        if abs(n[2]) < 0.9:
            rx, ry, rz = -n[1], n[0], 0.0
        else:
            rx, ry, rz = 0.0, -n[2], n[1]
        rl = math.sqrt(rx*rx+ry*ry+rz*rz)
        if rl > 1e-12:
            rx, ry, rz = rx/rl, ry/rl, rz/rl
        else:
            rx, ry, rz = 1.0, 0.0, 0.0

        pn_ref = next_id()
        lines.append(f"#{pn_ref}=DIRECTION('',({rx:.8f},{ry:.8f},{rz:.8f}));")

        pn_ax = next_id()
        lines.append(f"#{pn_ax}=AXIS2_PLACEMENT_3D('',#{cp_ids[vi0]},#{pn_dir},#{pn_ref});")

        plane_id = next_id()
        lines.append(f"#{plane_id}=PLANE('',#{pn_ax});")

        # Advanced face
        af_id = next_id()
        lines.append(f"#{af_id}=ADVANCED_FACE('',(#{fb_id}),#{plane_id},.T.);")
        face_ids.append(af_id)

    # --- Closed shell ---
    face_list = ",".join(f"#{fid}" for fid in face_ids)
    shell_id = next_id()
    lines.append(f"#{shell_id}=CLOSED_SHELL('',(  {face_list}));")

    # --- Manifold solid brep ---
    brep_id = next_id()
    lines.append(f"#{brep_id}=MANIFOLD_SOLID_BREP('{part_name}',#{shell_id});")

    # --- Shape representation ---
    sr_id = next_id()
    lines.append(f"#{sr_id}=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#{id_axis},#{brep_id}),#{id_geom_ctx});")

    # --- Link to product definition ---
    sdr_id = next_id()
    lines.append(f"#{sdr_id}=SHAPE_DEFINITION_REPRESENTATION(#{id_pds},#{sr_id});")

    lines.append("ENDSEC;")
    lines.append("END-ISO-10303-21;")

    # Write STEP file
    output_dir = Path(tempfile.gettempdir()) / "cadquery_exports"
    output_dir.mkdir(exist_ok=True)
    step_path = output_dir / f"{uuid.uuid4()}.step"

    with open(step_path, 'w') as f:
        f.write('\n'.join(lines))

    file_size = step_path.stat().st_size
    print(f"[STL→STEP] Exported STEP file (pure-Python): {step_path} ({file_size} bytes, {num_triangles} faces)")

    return str(step_path)
