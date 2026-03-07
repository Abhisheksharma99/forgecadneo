"""
Viewer service -- manages uploaded CAD files, converts STEP to STL,
and applies CAD operations using pythonOCC.

Public tool (no auth required) -- serves as a marketing funnel for ForgeCad Neo.
"""
import uuid
import json
import shutil
import logging
from pathlib import Path
from typing import Optional
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

VIEWER_DIR = Path("/tmp/fcn-viewer")
VIEWER_DIR.mkdir(exist_ok=True)

LEADS_FILE = VIEWER_DIR / "_leads.json"

# In-memory session registry
_sessions: dict = {}
SESSION_TTL = timedelta(hours=2)


class ViewerSession:
    def __init__(self, session_id: str, filename: str, is_step: bool):
        self.session_id = session_id
        self.filename = filename
        self.is_step = is_step
        self.created_at = datetime.utcnow()
        self.operation_history: list[str] = []
        self.dir = VIEWER_DIR / session_id

    @property
    def current_stl(self) -> Path:
        return self.dir / "current.stl"

    @property
    def current_step(self) -> Path:
        return self.dir / "current.step"

    @property
    def is_expired(self) -> bool:
        return datetime.utcnow() - self.created_at > SESSION_TTL


def _cleanup_expired():
    expired = [sid for sid, s in _sessions.items() if s.is_expired]
    for sid in expired:
        d = VIEWER_DIR / sid
        if d.exists():
            shutil.rmtree(d, ignore_errors=True)
        del _sessions[sid]


def _load_step_shape(step_path: Path):
    from OCC.Core.STEPControl import STEPControl_Reader
    reader = STEPControl_Reader()
    status = reader.ReadFile(str(step_path))
    if status != 1:
        raise ValueError(f"Failed to read STEP file (status={status})")
    reader.TransferRoots()
    return reader.OneShape()


def _save_step_shape(shape, step_path: Path):
    from OCC.Core.STEPControl import STEPControl_Writer, STEPControl_AsIs
    from OCC.Core.Interface import Interface_Static
    writer = STEPControl_Writer()
    Interface_Static.SetCVal("write.step.schema", "AP214")
    Interface_Static.SetCVal("write.step.unit", "MM")
    writer.Transfer(shape, STEPControl_AsIs)
    writer.Write(str(step_path))


def _export_stl(shape, stl_path: Path, quality: float = 0.05):
    from app.exporters.stl_exporter import export_stl
    export_stl(shape, stl_path, quality=quality)


def _get_shape_info(shape) -> dict:
    from OCC.Core.Bnd import Bnd_Box
    from OCC.Core.BRepBndLib import brepbndlib
    from OCC.Core.TopExp import TopExp_Explorer
    from OCC.Core.TopAbs import TopAbs_FACE, TopAbs_EDGE

    box = Bnd_Box()
    brepbndlib.Add(shape, box)
    xmin, ymin, zmin, xmax, ymax, zmax = box.Get()

    face_count = 0
    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        face_count += 1
        explorer.Next()

    edge_count = 0
    explorer = TopExp_Explorer(shape, TopAbs_EDGE)
    while explorer.More():
        edge_count += 1
        explorer.Next()

    return {
        "bounding_box": {
            "min": [round(xmin, 3), round(ymin, 3), round(zmin, 3)],
            "max": [round(xmax, 3), round(ymax, 3), round(zmax, 3)],
            "size": [round(xmax - xmin, 3), round(ymax - ymin, 3), round(zmax - zmin, 3)],
        },
        "faces": face_count,
        "edges": edge_count,
    }


# ── Upload ────────────────────────────────────────────

async def upload_file(filename: str, content: bytes) -> dict:
    _cleanup_expired()

    ext = Path(filename).suffix.lower()
    if ext not in (".stl", ".step", ".stp"):
        raise ValueError("Unsupported format. Use .stl, .step, or .stp")

    session_id = str(uuid.uuid4())
    session_dir = VIEWER_DIR / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    original_path = session_dir / f"original{ext}"
    original_path.write_bytes(content)

    is_step = ext in (".step", ".stp")
    stl_path = session_dir / "current.stl"
    info = {}

    if is_step:
        try:
            shape = _load_step_shape(original_path)
            shutil.copy(original_path, session_dir / "current.step")
            shutil.copy(original_path, session_dir / "backup_0.step")
            _export_stl(shape, stl_path)
            info = _get_shape_info(shape)
        except ImportError:
            shutil.rmtree(session_dir, ignore_errors=True)
            raise ValueError("STEP processing not available on this server")
        except Exception as e:
            shutil.rmtree(session_dir, ignore_errors=True)
            raise ValueError(f"Failed to process STEP file: {str(e)}")
    else:
        shutil.copy(original_path, stl_path)

    session = ViewerSession(session_id, filename, is_step)
    _sessions[session_id] = session

    return {
        "session_id": session_id,
        "filename": filename,
        "is_step": is_step,
        "stl_url": f"/api/viewer/{session_id}/stl",
        "step_available": is_step,
        "file_size": len(content),
        "stl_size": stl_path.stat().st_size if stl_path.exists() else 0,
        **info,
    }


def get_session(session_id: str) -> ViewerSession:
    session = _sessions.get(session_id)
    if not session or session.is_expired:
        raise ValueError("Session not found or expired")
    return session


# ── Convert STL → STEP ────────────────────────────────

def convert_session_to_step(session_id: str) -> dict:
    """Convert an STL-only session to STEP, enabling full CAD operations."""
    session = get_session(session_id)

    if session.is_step:
        # Already a STEP session — return current info
        try:
            shape = _load_step_shape(session.current_step)
            info = _get_shape_info(shape)
        except Exception:
            info = {}
        return {
            "success": True,
            "session_id": session_id,
            "is_step": True,
            "already_step": True,
            "stl_url": f"/api/viewer/{session_id}/stl",
            **info,
        }

    stl_path = session.current_stl
    if not stl_path.exists():
        raise ValueError("No STL file found in session")

    # Use cadquery_replay's convert_stl_to_step (pythonOCC or pure-Python)
    from app.core.cadquery_replay import convert_stl_to_step
    step_path_str = convert_stl_to_step(str(stl_path), part_name=f"model_{session_id[:8]}")

    # Copy the generated STEP to current.step
    import shutil as _shutil
    _shutil.copy(step_path_str, str(session.current_step))
    _shutil.copy(step_path_str, str(session.dir / "backup_0.step"))

    # Try to load the STEP shape for metadata and re-export clean STL
    info = {}
    try:
        shape = _load_step_shape(session.current_step)
        _export_stl(shape, session.current_stl)
        info = _get_shape_info(shape)
    except Exception as e:
        logger.warning(f"Could not load converted STEP for metadata: {e}")

    # Update session state
    session.is_step = True
    session.operation_history = []

    return {
        "success": True,
        "session_id": session_id,
        "is_step": True,
        "already_step": False,
        "stl_url": f"/api/viewer/{session_id}/stl",
        **info,
    }


# ── Generic operation wrapper ─────────────────────────

def _apply_operation(session_id: str, operation_name: str, operation_fn) -> dict:
    session = get_session(session_id)
    if not session.is_step:
        raise ValueError("CAD operations require a STEP file. STL files are view-only.")

    shape = _load_step_shape(session.current_step)

    backup_idx = len(session.operation_history)
    shutil.copy(session.current_step, session.dir / f"backup_{backup_idx}.step")

    new_shape = operation_fn(shape)

    _save_step_shape(new_shape, session.current_step)
    _export_stl(new_shape, session.current_stl)
    session.operation_history.append(operation_name)
    info = _get_shape_info(new_shape)

    return {
        "success": True,
        "operation": operation_name,
        "stl_url": f"/api/viewer/{session_id}/stl",
        "history_length": len(session.operation_history),
        **info,
    }


# ── Boolean ───────────────────────────────────────────

def boolean_operation(
    session_id: str, primitive: str, params: dict, op_type: str
) -> dict:
    def operation(shape):
        from OCC.Core.BRepPrimAPI import (
            BRepPrimAPI_MakeBox,
            BRepPrimAPI_MakeCylinder,
            BRepPrimAPI_MakeSphere,
            BRepPrimAPI_MakeCone,
        )
        from OCC.Core.BRepAlgoAPI import (
            BRepAlgoAPI_Fuse,
            BRepAlgoAPI_Cut,
            BRepAlgoAPI_Common,
        )
        from OCC.Core.gp import gp_Pnt, gp_Ax2, gp_Dir

        x = params.get("x", 0)
        y = params.get("y", 0)
        z = params.get("z", 0)

        if primitive == "box":
            w, h, d = params.get("width", 10), params.get("height", 10), params.get("depth", 10)
            tool = BRepPrimAPI_MakeBox(
                gp_Pnt(x - w / 2, y - h / 2, z - d / 2), w, h, d
            ).Shape()
        elif primitive == "cylinder":
            r = params.get("radius", 5)
            h = params.get("height", 20)
            axis_dir = params.get("axis", "z")
            dirs = {"x": gp_Dir(1, 0, 0), "y": gp_Dir(0, 1, 0), "z": gp_Dir(0, 0, 1)}
            ax = gp_Ax2(gp_Pnt(x, y, z), dirs.get(axis_dir, dirs["z"]))
            tool = BRepPrimAPI_MakeCylinder(ax, r, h).Shape()
        elif primitive == "sphere":
            r = params.get("radius", 5)
            tool = BRepPrimAPI_MakeSphere(gp_Pnt(x, y, z), r).Shape()
        elif primitive == "cone":
            r1, r2 = params.get("radius1", 10), params.get("radius2", 0)
            h = params.get("height", 20)
            axis_dir = params.get("axis", "z")
            dirs = {"x": gp_Dir(1, 0, 0), "y": gp_Dir(0, 1, 0), "z": gp_Dir(0, 0, 1)}
            ax = gp_Ax2(gp_Pnt(x, y, z), dirs.get(axis_dir, dirs["z"]))
            tool = BRepPrimAPI_MakeCone(ax, r1, r2, h).Shape()
        else:
            raise ValueError(f"Unknown primitive: {primitive}")

        ops = {
            "union": BRepAlgoAPI_Fuse,
            "subtract": BRepAlgoAPI_Cut,
            "intersect": BRepAlgoAPI_Common,
        }
        if op_type not in ops:
            raise ValueError(f"Unknown operation: {op_type}")

        result = ops[op_type](shape, tool)
        if not result.IsDone():
            raise ValueError("Boolean operation failed")
        return result.Shape()

    return _apply_operation(session_id, f"boolean_{op_type}_{primitive}", operation)


# ── Add Hole ──────────────────────────────────────────

def add_hole(
    session_id: str,
    x: float, y: float, z: float,
    diameter: float, depth: float,
    axis: str = "z",
) -> dict:
    def operation(shape):
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
        from OCC.Core.gp import gp_Pnt, gp_Ax2, gp_Dir

        radius = diameter / 2
        dirs = {"x": gp_Dir(1, 0, 0), "y": gp_Dir(0, 1, 0), "z": gp_Dir(0, 0, 1)}
        offsets = {
            "x": gp_Pnt(x - depth / 2, y, z),
            "y": gp_Pnt(x, y - depth / 2, z),
            "z": gp_Pnt(x, y, z - depth / 2),
        }
        ax = gp_Ax2(offsets.get(axis, offsets["z"]), dirs.get(axis, dirs["z"]))
        cylinder = BRepPrimAPI_MakeCylinder(ax, radius, depth).Shape()

        result = BRepAlgoAPI_Cut(shape, cylinder)
        if not result.IsDone():
            raise ValueError("Hole operation failed")
        return result.Shape()

    return _apply_operation(session_id, f"hole_d{diameter}", operation)


# ── Fillet ────────────────────────────────────────────

def fillet_edges(session_id: str, radius: float) -> dict:
    def operation(shape):
        from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeFillet
        from OCC.Core.TopExp import TopExp_Explorer
        from OCC.Core.TopAbs import TopAbs_EDGE

        fillet = BRepFilletAPI_MakeFillet(shape)
        explorer = TopExp_Explorer(shape, TopAbs_EDGE)
        count = 0
        while explorer.More():
            try:
                fillet.Add(radius, explorer.Current())
                count += 1
            except Exception:
                pass
            explorer.Next()

        if count == 0:
            raise ValueError("No edges found to fillet")

        fillet.Build()
        if not fillet.IsDone():
            raise ValueError("Fillet failed -- radius may be too large")
        return fillet.Shape()

    return _apply_operation(session_id, f"fillet_r{radius}", operation)


# ── Chamfer ───────────────────────────────────────────

def chamfer_edges(session_id: str, distance: float) -> dict:
    def operation(shape):
        from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeChamfer
        from OCC.Core.TopExp import TopExp_Explorer
        from OCC.Core.TopAbs import TopAbs_EDGE

        chamfer = BRepFilletAPI_MakeChamfer(shape)
        explorer = TopExp_Explorer(shape, TopAbs_EDGE)
        count = 0
        while explorer.More():
            try:
                chamfer.Add(distance, explorer.Current())
                count += 1
            except Exception:
                pass
            explorer.Next()

        if count == 0:
            raise ValueError("No edges found to chamfer")

        chamfer.Build()
        if not chamfer.IsDone():
            raise ValueError("Chamfer failed -- distance may be too large")
        return chamfer.Shape()

    return _apply_operation(session_id, f"chamfer_d{distance}", operation)


# ── Shell ─────────────────────────────────────────────

def shell_operation(session_id: str, thickness: float) -> dict:
    def operation(shape):
        from OCC.Core.BRepOffsetAPI import BRepOffsetAPI_MakeThickSolid
        from OCC.Core.TopTools import TopTools_ListOfShape

        faces_to_remove = TopTools_ListOfShape()
        maker = BRepOffsetAPI_MakeThickSolid()
        maker.MakeThickSolidBySimple(shape, -thickness)
        maker.Build()

        if not maker.IsDone():
            raise ValueError("Shell operation failed")
        return maker.Shape()

    return _apply_operation(session_id, f"shell_t{thickness}", operation)


# ── STL mesh transforms (mirror/scale work on raw STL) ────────

def _transform_stl_mesh(stl_path: Path, transform_fn, output_path: Path = None):
    """Read a binary STL, apply transform_fn to each vertex, write back."""
    import struct

    if output_path is None:
        output_path = stl_path

    data = stl_path.read_bytes()
    if len(data) < 84:
        raise ValueError("Invalid STL file")

    header = data[:80]
    num_triangles = struct.unpack_from('<I', data, 80)[0]
    expected = 84 + num_triangles * 50
    if len(data) < expected:
        raise ValueError("Truncated STL file")

    out = bytearray(header)
    out += struct.pack('<I', num_triangles)

    offset = 84
    for _ in range(num_triangles):
        # Normal (3 floats) + 3 vertices (9 floats) + attr (2 bytes) = 50 bytes
        nx, ny, nz = struct.unpack_from('<3f', data, offset)
        offset += 12
        verts = []
        for _ in range(3):
            x, y, z = struct.unpack_from('<3f', data, offset)
            offset += 12
            verts.append(transform_fn(x, y, z))
        # Transform normal too
        tnx, tny, tnz = transform_fn(nx, ny, nz)
        attr = struct.unpack_from('<H', data, offset)[0]
        offset += 2

        out += struct.pack('<3f', tnx, tny, tnz)
        for vx, vy, vz in verts:
            out += struct.pack('<3f', vx, vy, vz)
        out += struct.pack('<H', attr)

    output_path.write_bytes(bytes(out))


def _apply_stl_operation(session_id: str, operation_name: str, transform_fn) -> dict:
    """Apply a mesh transform to an STL-only session."""
    session = get_session(session_id)

    # Backup current STL
    backup_idx = len(session.operation_history)
    backup_path = session.dir / f"stl_backup_{backup_idx}.stl"
    shutil.copy(session.current_stl, backup_path)

    _transform_stl_mesh(session.current_stl, transform_fn)

    session.operation_history.append(operation_name)

    return {
        "success": True,
        "operation": operation_name,
        "stl_url": f"/api/viewer/{session_id}/stl",
        "history_length": len(session.operation_history),
    }


# ── Mirror ────────────────────────────────────────────

def mirror_operation(session_id: str, plane: str) -> dict:
    session = get_session(session_id)

    if session.is_step:
        # Use B-Rep mirror + fuse for STEP sessions
        def operation(shape):
            from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform
            from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Fuse
            from OCC.Core.gp import gp_Trsf, gp_Ax2, gp_Pnt, gp_Dir

            planes = {
                "xy": gp_Dir(0, 0, 1),
                "xz": gp_Dir(0, 1, 0),
                "yz": gp_Dir(1, 0, 0),
            }
            if plane not in planes:
                raise ValueError(f"Unknown plane: {plane}. Use xy, xz, or yz.")

            trsf = gp_Trsf()
            trsf.SetMirror(gp_Ax2(gp_Pnt(0, 0, 0), planes[plane]))

            transform = BRepBuilderAPI_Transform(shape, trsf, True)
            if not transform.IsDone():
                raise ValueError("Mirror operation failed")

            result = BRepAlgoAPI_Fuse(shape, transform.Shape())
            if not result.IsDone():
                raise ValueError("Fuse after mirror failed")
            return result.Shape()

        return _apply_operation(session_id, f"mirror_{plane}", operation)

    # STL mesh mirror — combine original + mirrored triangles
    planes_map = {"xy": (1, 1, -1), "xz": (1, -1, 1), "yz": (-1, 1, 1)}
    if plane not in planes_map:
        raise ValueError(f"Unknown plane: {plane}. Use xy, xz, or yz.")
    sx, sy, sz = planes_map[plane]

    import struct

    # Backup
    backup_idx = len(session.operation_history)
    backup_path = session.dir / f"stl_backup_{backup_idx}.stl"
    shutil.copy(session.current_stl, backup_path)

    data = session.current_stl.read_bytes()
    if len(data) < 84:
        raise ValueError("Invalid STL file")

    header = data[:80]
    num_triangles = struct.unpack_from('<I', data, 80)[0]

    # Build output: original triangles + mirrored triangles
    out = bytearray(header)
    out += struct.pack('<I', num_triangles * 2)

    # Copy original triangles
    out += data[84:84 + num_triangles * 50]

    # Add mirrored triangles (with flipped winding order to fix normals)
    offset = 84
    for _ in range(num_triangles):
        nx, ny, nz = struct.unpack_from('<3f', data, offset)
        offset += 12
        verts = []
        for _ in range(3):
            x, y, z = struct.unpack_from('<3f', data, offset)
            offset += 12
            verts.append((x * sx, y * sy, z * sz))
        attr = struct.unpack_from('<H', data, offset)[0]
        offset += 2

        # Flip normal and reverse winding order for correct face orientation
        out += struct.pack('<3f', nx * sx, ny * sy, nz * sz)
        for vx, vy, vz in reversed(verts):
            out += struct.pack('<3f', vx, vy, vz)
        out += struct.pack('<H', attr)

    session.current_stl.write_bytes(bytes(out))
    session.operation_history.append(f"mirror_{plane}")

    return {
        "success": True,
        "operation": f"mirror_{plane}",
        "stl_url": f"/api/viewer/{session_id}/stl",
        "history_length": len(session.operation_history),
    }


# ── Scale ─────────────────────────────────────────────

def scale_operation(session_id: str, factor: float) -> dict:
    session = get_session(session_id)

    if session.is_step:
        def operation(shape):
            from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform
            from OCC.Core.gp import gp_Trsf, gp_Pnt

            trsf = gp_Trsf()
            trsf.SetScale(gp_Pnt(0, 0, 0), factor)

            transform = BRepBuilderAPI_Transform(shape, trsf, True)
            if not transform.IsDone():
                raise ValueError("Scale operation failed")
            return transform.Shape()

        return _apply_operation(session_id, f"scale_{factor}x", operation)

    # STL mesh scale — scale vertices, normals stay the same direction
    def transform(x, y, z):
        return (x * factor, y * factor, z * factor)

    return _apply_stl_operation(session_id, f"scale_{factor}x", transform)


# ── Undo ──────────────────────────────────────────────

def undo_operation(session_id: str) -> dict:
    session = get_session(session_id)
    if not session.operation_history:
        raise ValueError("Nothing to undo")

    backup_idx = len(session.operation_history) - 1

    if session.is_step:
        backup_path = session.dir / f"backup_{backup_idx}.step"
        if not backup_path.exists():
            raise ValueError("Backup not found")

        shutil.copy(backup_path, session.current_step)
        shape = _load_step_shape(session.current_step)
        _export_stl(shape, session.current_stl)
        info = _get_shape_info(shape)
    else:
        # STL-only undo
        backup_path = session.dir / f"stl_backup_{backup_idx}.stl"
        if not backup_path.exists():
            raise ValueError("Backup not found")
        shutil.copy(backup_path, session.current_stl)
        info = {}

    undone = session.operation_history.pop()

    return {
        "success": True,
        "undone_operation": undone,
        "stl_url": f"/api/viewer/{session_id}/stl",
        "history_length": len(session.operation_history),
        **info,
    }


# ── Lead Capture ──────────────────────────────────────

def capture_lead(name: str, email: str, company: Optional[str] = None, use_case: Optional[str] = None) -> dict:
    leads = []
    if LEADS_FILE.exists():
        try:
            leads = json.loads(LEADS_FILE.read_text())
        except Exception:
            leads = []

    leads.append({
        "name": name,
        "email": email,
        "company": company or "",
        "use_case": use_case or "",
        "source": "cad_viewer",
        "timestamp": datetime.utcnow().isoformat(),
    })

    LEADS_FILE.write_text(json.dumps(leads, indent=2))
    logger.info(f"Lead captured: {email} from CAD Viewer")

    return {"success": True, "message": "Thank you! We'll be in touch."}
