"""
CAM endpoints: a shop's tool library, and milling G-code generated against it.

Tool libraries are per-user and private — they encode what a shop owns and the
cutting data it trusts, which is not something to share or infer.
"""
from __future__ import annotations

import os
import tempfile
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.cam.post import POSTS, get_post
from app.cam.toolpaths import (
    CamError,
    ContourFeature,
    HoleFeature,
    JobSpec,
    PocketFeature,
    features_from_sheet,
    min_corner_radius,
    offsetting_available,
    plan_job,
)
from app.cam.feeds import MATERIAL_FACTORS
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.cam import TOOL_MATERIALS, TOOL_TYPES, CamJob, CamTool, CamToolLibrary
from app.models.user import User
from app.schemas.cam import (
    CamCapabilities,
    ExtractedHole,
    ExtractedProfile,
    ExtractedSheet,
    ExtractFeaturesResponse,
    CamJobRequest,
    CamJobResponse,
    CamOperationSummary,
    ToolCreate,
    ToolLibraryCreate,
    ToolLibraryResponse,
    ToolLibraryUpdate,
    ToolResponse,
    ToolUpdate,
)
from app.services.activity_service import log_activity

router = APIRouter(prefix="/api/cam", tags=["cam"])

MM_PER_INCH = 25.4


def _gcode_dir() -> Path:
    """Where generated programs are written.

    FORGECAD_GCODE_DIR points at a mounted volume in deployment; the temp dir is
    only a dev fallback. A container restart must not lose a program a machinist
    is about to run.
    """
    d = Path(os.getenv("FORGECAD_GCODE_DIR") or (Path(tempfile.gettempdir()) / "forgecad_gcode"))
    d.mkdir(parents=True, exist_ok=True)
    return d


def _owned_library(db: Session, library_id, user: User) -> CamToolLibrary:
    lib = db.query(CamToolLibrary).filter(CamToolLibrary.id == library_id).first()
    if not lib:
        raise HTTPException(404, "Tool library not found")
    if str(lib.user_id) != str(user.id):
        raise HTTPException(403, "Access denied")
    return lib


def _library_response(db: Session, lib: CamToolLibrary) -> ToolLibraryResponse:
    count = db.query(CamTool).filter(CamTool.library_id == lib.id).count()
    return ToolLibraryResponse(
        id=lib.id,
        name=lib.name,
        description=lib.description,
        units=lib.units,
        is_default=lib.is_default,
        tool_count=count,
    )


def _tool_response(tool: CamTool, units: str) -> ToolResponse:
    data = ToolResponse.model_validate(tool)
    data.display_units = units
    data.diameter_display = round(
        tool.diameter_mm / MM_PER_INCH if units == "inch" else tool.diameter_mm, 4
    )
    return data


# ---------------------------------------------------------------------------
# Capabilities
# ---------------------------------------------------------------------------

@router.get("/capabilities", response_model=CamCapabilities)
def capabilities():
    """What this deployment can do — the frontend disables what is missing."""
    available = offsetting_available()
    return CamCapabilities(
        toolpaths_available=available,
        posts=sorted(POSTS),
        tool_types=list(TOOL_TYPES),
        tool_materials=list(TOOL_MATERIALS),
        materials=sorted(set(MATERIAL_FACTORS)),
        reason=None if available else (
            "Milling toolpaths need the FreeCAD environment. Drilling and tapping "
            "still work; pockets and contours do not."
        ),
    )


# ---------------------------------------------------------------------------
# Tool libraries
# ---------------------------------------------------------------------------

@router.get("/libraries", response_model=List[ToolLibraryResponse])
def list_libraries(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    libs = (
        db.query(CamToolLibrary)
        .filter(CamToolLibrary.user_id == current_user.id)
        .order_by(CamToolLibrary.is_default.desc(), CamToolLibrary.name)
        .all()
    )
    return [_library_response(db, lib) for lib in libs]


@router.post("/libraries", response_model=ToolLibraryResponse, status_code=201)
def create_library(
    body: ToolLibraryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(CamToolLibrary)
        .filter(
            CamToolLibrary.user_id == current_user.id,
            CamToolLibrary.name == body.name,
        )
        .first()
    )
    if existing:
        raise HTTPException(409, f"A library named '{body.name}' already exists")

    lib = CamToolLibrary(
        user_id=current_user.id,
        name=body.name,
        description=body.description,
        units=body.units,
        is_default=body.is_default,
    )
    if body.is_default:
        _clear_other_defaults(db, current_user.id, None)
    db.add(lib)
    db.commit()
    db.refresh(lib)
    log_activity(db, current_user.id, "create_tool_library", "cam_library", lib.id,
                 {"name": lib.name})
    return _library_response(db, lib)


def _clear_other_defaults(db: Session, user_id, keep_id) -> None:
    q = db.query(CamToolLibrary).filter(
        CamToolLibrary.user_id == user_id, CamToolLibrary.is_default.is_(True)
    )
    if keep_id is not None:
        q = q.filter(CamToolLibrary.id != keep_id)
    for other in q.all():
        other.is_default = False


@router.patch("/libraries/{library_id}", response_model=ToolLibraryResponse)
def update_library(
    library_id: uuid.UUID,
    body: ToolLibraryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(lib, field, value)
    if body.is_default:
        _clear_other_defaults(db, current_user.id, lib.id)
    db.commit()
    db.refresh(lib)
    return _library_response(db, lib)


@router.delete("/libraries/{library_id}")
def delete_library(
    library_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    db.delete(lib)
    db.commit()
    log_activity(db, current_user.id, "delete_tool_library", "cam_library", library_id)
    return {"message": "Tool library deleted"}


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

@router.get("/libraries/{library_id}/tools", response_model=List[ToolResponse])
def list_tools(
    library_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    tools = (
        db.query(CamTool)
        .filter(CamTool.library_id == lib.id)
        .order_by(CamTool.tool_number)
        .all()
    )
    return [_tool_response(t, lib.units) for t in tools]


@router.post("/libraries/{library_id}/tools", response_model=ToolResponse, status_code=201)
def create_tool(
    library_id: uuid.UUID,
    body: ToolCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    clash = (
        db.query(CamTool)
        .filter(CamTool.library_id == lib.id, CamTool.tool_number == body.tool_number)
        .first()
    )
    if clash:
        raise HTTPException(
            409, f"Tool number {body.tool_number} is already used by '{clash.name}'"
        )
    tool = CamTool(library_id=lib.id, **body.model_dump())
    db.add(tool)
    db.commit()
    db.refresh(tool)
    return _tool_response(tool, lib.units)


@router.patch("/libraries/{library_id}/tools/{tool_id}", response_model=ToolResponse)
def update_tool(
    library_id: uuid.UUID,
    tool_id: uuid.UUID,
    body: ToolUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    tool = (
        db.query(CamTool)
        .filter(CamTool.id == tool_id, CamTool.library_id == lib.id)
        .first()
    )
    if not tool:
        raise HTTPException(404, "Tool not found")
    changes = body.model_dump(exclude_unset=True)
    new_number = changes.get("tool_number")
    if new_number is not None and new_number != tool.tool_number:
        clash = (
            db.query(CamTool)
            .filter(CamTool.library_id == lib.id, CamTool.tool_number == new_number)
            .first()
        )
        if clash:
            raise HTTPException(409, f"Tool number {new_number} is already in use")
    for field, value in changes.items():
        setattr(tool, field, value)
    db.commit()
    db.refresh(tool)
    return _tool_response(tool, lib.units)


@router.delete("/libraries/{library_id}/tools/{tool_id}")
def delete_tool(
    library_id: uuid.UUID,
    tool_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lib = _owned_library(db, library_id, current_user)
    tool = (
        db.query(CamTool)
        .filter(CamTool.id == tool_id, CamTool.library_id == lib.id)
        .first()
    )
    if not tool:
        raise HTTPException(404, "Tool not found")
    db.delete(tool)
    db.commit()
    return {"message": "Tool deleted"}


@router.post("/libraries/{library_id}/seed", response_model=List[ToolResponse])
def seed_starter_tools(
    library_id: uuid.UUID,
    units: str = Query("mm", pattern="^(mm|inch)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add a conventional starter set so a new library is usable immediately.

    These are ordinary shop tools with conservative aluminium cutting data. They
    are a starting point to edit, not a claim about what the shop owns — which
    is why nothing is seeded unless it is asked for.
    """
    lib = _owned_library(db, library_id, current_user)
    if db.query(CamTool).filter(CamTool.library_id == lib.id).count():
        raise HTTPException(409, "Library already has tools; seeding would duplicate them")

    starter = _IMPERIAL_STARTER if units == "inch" else _METRIC_STARTER
    for spec in starter:
        db.add(CamTool(library_id=lib.id, **spec))
    db.commit()
    tools = (
        db.query(CamTool)
        .filter(CamTool.library_id == lib.id)
        .order_by(CamTool.tool_number)
        .all()
    )
    return [_tool_response(t, lib.units) for t in tools]


_METRIC_STARTER = [
    dict(tool_number=1, name="6mm 90° spot drill", tool_type="spotdrill",
         diameter_mm=6.0, flutes=2, point_angle_deg=90,
         surface_speed_m_min=120, feed_per_tooth_mm=0.05),
    dict(tool_number=2, name="3mm drill", tool_type="drill", diameter_mm=3.0,
         flutes=2, point_angle_deg=135, surface_speed_m_min=90,
         feed_per_tooth_mm=0.06),
    dict(tool_number=3, name="5mm drill", tool_type="drill", diameter_mm=5.0,
         flutes=2, point_angle_deg=135, surface_speed_m_min=90,
         feed_per_tooth_mm=0.09),
    dict(tool_number=4, name="M6x1 tap", tool_type="tap", diameter_mm=6.0,
         flutes=3, thread_pitch_mm=1.0),
    dict(tool_number=5, name="6mm 3FL endmill", tool_type="endmill",
         diameter_mm=6.0, flutes=3, surface_speed_m_min=250,
         feed_per_tooth_mm=0.05, max_doc_mm=3.0),
    dict(tool_number=6, name="10mm 3FL endmill", tool_type="endmill",
         diameter_mm=10.0, flutes=3, surface_speed_m_min=250,
         feed_per_tooth_mm=0.09, max_doc_mm=5.0),
]

_IMPERIAL_STARTER = [
    dict(tool_number=1, name='1/4" 90° spot drill', tool_type="spotdrill",
         diameter_mm=6.35, flutes=2, point_angle_deg=90,
         surface_speed_m_min=120, feed_per_tooth_mm=0.05),
    dict(tool_number=2, name='#21 (.159") drill', tool_type="drill",
         diameter_mm=4.039, flutes=2, point_angle_deg=135,
         surface_speed_m_min=90, feed_per_tooth_mm=0.08),
    dict(tool_number=3, name='1/4" drill', tool_type="drill", diameter_mm=6.35,
         flutes=2, point_angle_deg=135, surface_speed_m_min=90,
         feed_per_tooth_mm=0.10),
    dict(tool_number=4, name="10-32 UNF tap", tool_type="tap", diameter_mm=4.826,
         flutes=3, thread_pitch_mm=MM_PER_INCH / 32),
    dict(tool_number=5, name='1/4" 3FL endmill', tool_type="endmill",
         diameter_mm=6.35, flutes=3, surface_speed_m_min=250,
         feed_per_tooth_mm=0.05, max_doc_mm=3.0),
    dict(tool_number=6, name='3/8" 3FL endmill', tool_type="endmill",
         diameter_mm=9.525, flutes=3, surface_speed_m_min=250,
         feed_per_tooth_mm=0.09, max_doc_mm=4.0),
]


# ---------------------------------------------------------------------------
# Job generation
# ---------------------------------------------------------------------------

@router.post("/jobs", response_model=CamJobResponse, status_code=201)
def create_job(
    body: CamJobRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Plan a milling job and post-process it into G-code."""
    lib = _owned_library(db, body.library_id, current_user)
    tools = db.query(CamTool).filter(CamTool.library_id == lib.id).all()

    if not (body.holes or body.pockets or body.contours):
        raise HTTPException(400, "Provide at least one hole, pocket or contour")

    job_row = CamJob(
        user_id=current_user.id,
        session_id=body.session_id,
        library_id=lib.id,
        name=body.name,
        material=body.material,
        stock_length_mm=body.stock_length_mm,
        stock_width_mm=body.stock_width_mm,
        stock_height_mm=body.stock_height_mm,
        post_processor=body.post_processor,
        safe_height_mm=body.safe_z_mm,
        clearance_height_mm=body.clearance_z_mm,
        status="running",
    )
    db.add(job_row)
    db.commit()
    db.refresh(job_row)

    spec = JobSpec(
        name=body.name,
        material=body.material,
        stock_height_mm=body.stock_height_mm or 0.0,
        safe_z_mm=body.safe_z_mm,
        clearance_z_mm=body.clearance_z_mm,
        stepover_frac=body.stepover_frac,
        stepdown_frac=body.stepdown_frac,
        max_rpm=body.max_rpm,
        finish_allowance_mm=body.finish_allowance_mm,
        spot_drill=body.spot_drill,
    )

    try:
        program, warnings = plan_job(
            spec,
            tools,
            holes=[
                HoleFeature(
                    h.x, h.y, h.diameter_mm, h.depth_mm, h.threaded, h.thread_pitch_mm
                )
                for h in body.holes
            ],
            pockets=[
                PocketFeature([tuple(p) for p in pk.points], pk.depth_mm, pk.label)
                for pk in body.pockets
            ],
            contours=[
                ContourFeature(
                    [tuple(p) for p in c.points], c.depth_mm, c.side, c.label
                )
                for c in body.contours
            ],
        )
        gcode = get_post(body.post_processor, body.output_units).render(program)
    except CamError as e:
        job_row.status = "failed"
        job_row.error_message = str(e)[:1000]
        db.commit()
        raise HTTPException(422, str(e))
    except ValueError as e:
        job_row.status = "failed"
        job_row.error_message = str(e)[:1000]
        db.commit()
        raise HTTPException(400, str(e))

    path = _gcode_dir() / f"{job_row.id}.nc"
    path.write_text(gcode)

    operations = [
        CamOperationSummary(
            name=op.name,
            tool_number=op.tool_number,
            tool_name=op.tool_name,
            tool_diameter_mm=op.tool_diameter_mm,
            rpm=op.rpm,
            move_count=len(op.moves),
        )
        for op in program.operations
    ]
    job_row.status = "complete"
    job_row.gcode_path = str(path)
    job_row.operations = [op.model_dump() for op in operations]
    db.commit()

    log_activity(db, current_user.id, "generate_gcode", "cam_job", job_row.id,
                 {"post": body.post_processor, "operations": len(operations)})

    return CamJobResponse(
        id=job_row.id,
        name=job_row.name,
        status=job_row.status,
        post_processor=body.post_processor,
        output_units=body.output_units,
        operations=operations,
        warnings=warnings,
        gcode_lines=len(gcode.splitlines()),
        download_url=f"/api/cam/jobs/{job_row.id}/gcode",
    )


@router.get("/jobs/{job_id}/gcode")
def download_gcode(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.query(CamJob).filter(CamJob.id == job_id).first()
    if not job:
        raise HTTPException(404, "Job not found")
    if str(job.user_id) != str(current_user.id):
        raise HTTPException(403, "Access denied")
    if not job.gcode_path or not Path(job.gcode_path).is_file():
        raise HTTPException(404, "G-code for this job is no longer available")

    safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in job.name) or "part"
    return FileResponse(
        job.gcode_path, media_type="text/plain", filename=f"{safe}.nc"
    )


@router.get("/jobs")
def list_jobs(
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    jobs = (
        db.query(CamJob)
        .filter(CamJob.user_id == current_user.id)
        .order_by(CamJob.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": str(j.id),
            "name": j.name,
            "status": j.status,
            "post_processor": j.post_processor,
            "session_id": j.session_id,
            "operations": j.operations or [],
            "error_message": j.error_message,
            "created_at": j.created_at,
            "download_url": f"/api/cam/jobs/{j.id}/gcode" if j.gcode_path else None,
        }
        for j in jobs
    ]


# ---------------------------------------------------------------------------
# Feature recovery from a drawing
# ---------------------------------------------------------------------------

@router.post("/extract-features", response_model=ExtractFeaturesResponse)
async def extract_features(
    file: UploadFile = File(..., description="CAD-exported PDF drawing"),
    current_user: User = Depends(get_current_user),
):
    """Recover machinable features from a drawing PDF, per sheet.

    Returns holes and closed profiles in machine coordinates, ready to submit to
    /jobs once the caller supplies depths — depth lives in section views and
    callouts, not in the plan geometry, so it cannot be recovered here and is
    never guessed.
    """
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(400, "Upload a PDF drawing exported from CAD")

    suffix = Path(file.filename).suffix or ".pdf"
    tmp_dir = Path(tempfile.mkdtemp(prefix="forgecad_cam_"))
    tmp_path = tmp_dir / f"drawing{suffix}"
    tmp_path.write_bytes(await file.read())

    try:
        from app.ai.pdf_geometry import extract_sheet_geometry

        sheets = extract_sheet_geometry(str(tmp_path))
    except Exception as e:
        raise HTTPException(422, f"Could not read the drawing: {e}")
    finally:
        # The PNGs the rasteriser may have written live alongside it.
        for leftover in tmp_dir.glob("*"):
            leftover.unlink(missing_ok=True)
        tmp_dir.rmdir()

    if not sheets:
        raise HTTPException(
            422,
            "No vector geometry found. This looks like a scanned or raster PDF; "
            "feature recovery needs a PDF exported from CAD.",
        )

    warnings: List[str] = []
    out: List[ExtractedSheet] = []

    for sheet in sheets:
        item = ExtractedSheet(
            index=sheet.index,
            n_sheets=sheet.n_sheets,
            units=sheet.units,
            scale_pts_per_unit=sheet.scale_pts_per_unit,
            resolved=sheet.resolved,
        )
        if not sheet.resolved or sheet.outline is None:
            warnings.append(
                f"Sheet {sheet.index + 1}: could not establish the drawing scale, "
                "so its geometry is not usable. Check the overall width and height "
                "are both dimensioned."
            )
            out.append(item)
            continue

        unit_scale = MM_PER_INCH if sheet.units == "inch" else 1.0
        part_height = sheet.outline.height * unit_scale
        item.outline_width_mm = round(sheet.outline.width * unit_scale, 4)
        item.outline_height_mm = round(part_height, 4)

        # Depths are supplied by the caller; unit placeholders keep the shared
        # conversion honest without implying a recovered value.
        holes, pockets = features_from_sheet(
            sheet,
            part_height_mm=part_height,
            unit_scale=unit_scale,
            pocket_depth_mm=1.0,
            hole_depth_mm=1.0,
        )
        item.holes = [
            ExtractedHole(
                x=h.x,
                y=h.y,
                diameter_mm=round(h.diameter_mm, 4),
                diameters_mm=[round(d * unit_scale, 4) for d in sorted(c.diameters)],
            )
            for h, c in zip(holes, sheet.circles)
        ]
        item.profiles = [
            ExtractedProfile(
                label=p.label,
                points=p.points,
                width_mm=round(max(x for x, _ in p.points) - min(x for x, _ in p.points), 4),
                height_mm=round(max(y for _, y in p.points) - min(y for _, y in p.points), 4),
                min_corner_radius_mm=(
                    round(r, 4) if (r := min_corner_radius(p.points)) else None
                ),
            )
            for p in pockets
        ]
        out.append(item)

    if not any(s.resolved for s in out):
        raise HTTPException(
            422,
            "The drawing scale could not be established on any sheet. Feature "
            "recovery needs the overall width and height dimensioned in the text.",
        )
    return ExtractFeaturesResponse(sheets=out, warnings=warnings)
