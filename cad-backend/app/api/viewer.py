"""
Free CAD Viewer API -- public endpoints, no authentication required.
Upload STL/STEP files, view in browser, apply CAD operations.
Doubles as a marketing funnel for ForgeCad Neo.
"""
import logging
from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, EmailStr
from typing import Optional

from app.services.viewer_service import (
    upload_file,
    get_session,
    boolean_operation,
    add_hole,
    fillet_edges,
    chamfer_edges,
    shell_operation,
    mirror_operation,
    scale_operation,
    undo_operation,
    capture_lead,
    convert_session_to_step,
    VIEWER_DIR,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/viewer", tags=["viewer"])


# ── Upload ────────────────────────────────────────────

@router.post("/upload")
async def upload_cad_file(file: UploadFile = File(...)):
    """Upload an STL or STEP file for viewing and editing."""
    if not file.filename:
        raise HTTPException(400, "No filename provided")

    content = await file.read()
    if len(content) > 100 * 1024 * 1024:  # 100MB limit
        raise HTTPException(413, "File too large (max 100MB)")

    try:
        result = await upload_file(file.filename, content)
        return result
    except ValueError as e:
        raise HTTPException(400, str(e))


# ── Download STL/STEP ─────────────────────────────────

@router.get("/{session_id}/stl")
async def download_stl(session_id: str):
    """Get the current STL preview for a session."""
    stl_path = VIEWER_DIR / session_id / "current.stl"
    if not stl_path.exists():
        raise HTTPException(404, "Session not found")
    return FileResponse(
        stl_path,
        media_type="application/octet-stream",
        filename="model.stl",
    )


@router.get("/{session_id}/step")
async def download_step(session_id: str):
    """Download the current STEP file (if available)."""
    step_path = VIEWER_DIR / session_id / "current.step"
    if not step_path.exists():
        raise HTTPException(404, "STEP file not available for this session")
    return FileResponse(
        step_path,
        media_type="application/octet-stream",
        filename="model.step",
    )


# ── Model Info ────────────────────────────────────────

@router.get("/{session_id}/info")
async def get_model_info(session_id: str):
    """Get model metadata (bounding box, faces, edges)."""
    try:
        session = get_session(session_id)
    except ValueError as e:
        raise HTTPException(404, str(e))

    result = {
        "session_id": session_id,
        "filename": session.filename,
        "is_step": session.is_step,
        "operations": session.operation_history,
    }

    if session.is_step:
        try:
            from app.services.viewer_service import _load_step_shape, _get_shape_info
            shape = _load_step_shape(session.current_step)
            result.update(_get_shape_info(shape))
        except Exception:
            pass

    return result


# ── Convert STL → STEP ────────────────────────────────

@router.post("/{session_id}/convert-to-step")
async def convert_to_step(session_id: str):
    """Convert an STL session to STEP format, enabling full CAD operations."""
    try:
        return convert_session_to_step(session_id)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"STEP conversion failed for {session_id}: {e}")
        raise HTTPException(500, f"STEP conversion failed: {str(e)}")


# ── CAD Operations ────────────────────────────────────

class BooleanRequest(BaseModel):
    primitive: str  # box, cylinder, sphere, cone
    op_type: str  # union, subtract, intersect
    x: float = 0
    y: float = 0
    z: float = 0
    width: Optional[float] = 10
    height: Optional[float] = 10
    depth: Optional[float] = 10
    radius: Optional[float] = 5
    radius1: Optional[float] = 10
    radius2: Optional[float] = 0
    axis: Optional[str] = "z"


@router.post("/{session_id}/boolean")
async def apply_boolean(session_id: str, req: BooleanRequest):
    """Apply boolean operation with a primitive shape."""
    try:
        params = req.model_dump(exclude={"primitive", "op_type"})
        return boolean_operation(session_id, req.primitive, params, req.op_type)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Boolean operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class HoleRequest(BaseModel):
    x: float = 0
    y: float = 0
    z: float = 0
    diameter: float = 5
    depth: float = 50
    axis: str = "z"


@router.post("/{session_id}/hole")
async def apply_hole(session_id: str, req: HoleRequest):
    """Add a cylindrical hole at the specified position."""
    try:
        return add_hole(session_id, req.x, req.y, req.z, req.diameter, req.depth, req.axis)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Hole operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class FilletRequest(BaseModel):
    radius: float = 1.0


@router.post("/{session_id}/fillet")
async def apply_fillet(session_id: str, req: FilletRequest):
    """Fillet (round) all edges with the given radius."""
    try:
        return fillet_edges(session_id, req.radius)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Fillet operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class ChamferRequest(BaseModel):
    distance: float = 1.0


@router.post("/{session_id}/chamfer")
async def apply_chamfer(session_id: str, req: ChamferRequest):
    """Chamfer all edges with the given distance."""
    try:
        return chamfer_edges(session_id, req.distance)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Chamfer operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class ShellRequest(BaseModel):
    thickness: float = 2.0


@router.post("/{session_id}/shell")
async def apply_shell(session_id: str, req: ShellRequest):
    """Shell (hollow out) the model with the given wall thickness."""
    try:
        return shell_operation(session_id, req.thickness)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Shell operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class MirrorRequest(BaseModel):
    plane: str = "yz"  # xy, xz, yz


@router.post("/{session_id}/mirror")
async def apply_mirror(session_id: str, req: MirrorRequest):
    """Mirror and fuse the model across a plane."""
    try:
        return mirror_operation(session_id, req.plane)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Mirror operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


class ScaleRequest(BaseModel):
    factor: float = 2.0


@router.post("/{session_id}/scale")
async def apply_scale(session_id: str, req: ScaleRequest):
    """Scale the model uniformly."""
    if req.factor <= 0:
        raise HTTPException(400, "Scale factor must be positive")
    try:
        return scale_operation(session_id, req.factor)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logger.error(f"Scale operation failed: {e}")
        raise HTTPException(500, f"Operation failed: {str(e)}")


@router.post("/{session_id}/undo")
async def apply_undo(session_id: str):
    """Undo the last operation."""
    try:
        return undo_operation(session_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ── Lead Capture ──────────────────────────────────────

class LeadCaptureRequest(BaseModel):
    name: str
    email: EmailStr
    company: Optional[str] = None
    use_case: Optional[str] = None


@router.post("/capture-lead")
async def capture_viewer_lead(req: LeadCaptureRequest):
    """Capture a lead from the free CAD viewer tool."""
    try:
        return capture_lead(req.name, req.email, req.company, req.use_case)
    except Exception as e:
        logger.error(f"Lead capture failed: {e}")
        raise HTTPException(500, "Failed to capture lead")
