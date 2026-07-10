"""app/api/drawings.py — P2.1–P2.3 stateless 3D→2D drawing API.

POST /api/drawings/generate
  Accepts a multipart-form STEP or STL upload + options; runs the drawing
  engine off the event loop in a dedicated 2-slot limiter; returns SVG JSON
  or DXF FileResponse.  Auth required, 10/min rate limit, org geofence,
  0-amount drawing_2d credit transaction + activity log.
"""
from __future__ import annotations

import functools
import logging
import os
import tempfile
from typing import Optional

import anyio
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.middleware.rate_limit import limiter
from app.models.credit import CreditTransaction
from app.models.user import User
from app.services.activity_service import log_activity

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/drawings", tags=["drawings"])

# Dedicated concurrency limiter for HLR (CPU-heavy).
# Keeps drawing work off the default anyio thread pool that AI calls share.
_drawing_limiter = anyio.CapacityLimiter(2)

_MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
_ALLOWED_EXTENSIONS = {".stl", ".step", ".stp"}


def _require_geofenced_user(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency: verify auth + apply org geofence. No credit check."""
    from app.dependencies.credits import _get_org_and_membership, _check_geofence

    org, _ = _get_org_and_membership(db, current_user.id)
    if org:
        _check_geofence(request, db, org.id)
    return current_user


def _unlink_quietly(path: str) -> None:
    """Remove a file, swallowing OSError (for BackgroundTask use)."""
    try:
        os.unlink(path)
    except OSError:
        pass


@router.post("/generate")
@limiter.limit("10/minute")
async def generate_drawing_endpoint(
    request: Request,
    file: UploadFile = File(..., description="STEP (.step/.stp) or STL (.stl) file"),
    views: str = Form("front,top,right,iso"),
    sheet: str = Form("A4"),
    format: str = Form("svg"),
    include_hidden: bool = Form(True),
    include_dimensions: bool = Form(True),
    part_name: Optional[str] = Form(None),
    session_id: Optional[str] = Query(None, description="For logging/title only"),
    current_user: User = Depends(_require_geofenced_user),
    db: Session = Depends(get_db),
):
    """Generate a 2D engineering drawing from a STEP or STL file.

    - format=svg  → JSON: {"success": true, "drawing": {svg, scale_label, sheet, views, source_kind, warnings}}
    - format=dxf  → FileResponse (application/dxf)

    Errors: 413 oversized · 422 bad extension or degenerate geometry · 504 timeout
    """
    from app.core.drawing.engine import (
        DrawingGeometryError,
        DrawingRequest,
        DrawingTimeoutError,
        generate_drawing,
    )
    from app.core.drawing.types import SheetSize, ViewName

    # --- Validate extension ---
    filename = file.filename or ""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in _ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unsupported file type '{ext}'. Accepted: .stl, .step, .stp",
        )

    # --- Validate sheet ---
    try:
        sheet_enum = SheetSize(sheet.upper())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid sheet size '{sheet}'. Use 'A4' or 'A3'.",
        )

    # --- Validate format ---
    fmt = format.lower()
    if fmt not in ("svg", "dxf"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="format must be 'svg' or 'dxf'",
        )

    # --- Parse views ---
    view_map = {v.value: v for v in ViewName}
    requested_views: list[ViewName] = []
    for v_str in views.split(","):
        v_str = v_str.strip().lower()
        if not v_str:
            continue
        if v_str not in view_map:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown view '{v_str}'. Valid: front, top, bottom, right, left, back, iso",
            )
        requested_views.append(view_map[v_str])
    if not requested_views:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one view is required",
        )

    # --- Read + size-check upload ---
    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=(
                f"File exceeds the 50 MB limit "
                f"({len(content) // (1024 * 1024)} MB uploaded)"
            ),
        )

    effective_part_name = (
        part_name or os.path.splitext(filename)[0] or "Part"
    )

    # --- Write upload to temp file ---
    tmp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        req = DrawingRequest(
            source_path=tmp_path,
            views=requested_views,
            sheet=sheet_enum,
            format=fmt,
            include_hidden=include_hidden,
            include_dimensions=include_dimensions,
            part_name=effective_part_name,
        )

        # --- Run engine off event loop in dedicated 2-slot limiter ---
        try:
            result = await anyio.to_thread.run_sync(
                functools.partial(generate_drawing, req),
                limiter=_drawing_limiter,
            )
        except DrawingTimeoutError as exc:
            raise HTTPException(status_code=504, detail=str(exc))
        except DrawingGeometryError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            )

        # --- 0-amount drawing_2d credit transaction (non-fatal) ---
        try:
            tx = CreditTransaction(
                user_id=current_user.id,
                amount=0,
                transaction_type="drawing_2d",
                description="2D drawing generation (deterministic; no credit charge)",
                session_id=session_id,
            )
            db.add(tx)
            db.commit()
        except Exception:
            logger.warning(
                "drawing_2d transaction write failed (non-fatal)", exc_info=True
            )
            db.rollback()

        # --- Activity log (non-fatal — log_activity swallows exceptions) ---
        log_activity(
            db,
            current_user.id,
            "generate_drawing",
            "drawing",
            None,
            {
                "format": fmt,
                "sheet": sheet,
                "views": views,
                "part_name": effective_part_name,
                "source_kind": result.source_kind,
                "warnings": result.warnings,
                "session_id": session_id,
            },
            request,
        )

        # --- Build response ---
        if fmt == "svg":
            return {
                "success": True,
                "drawing": {
                    "svg": result.svg,
                    "scale_label": result.scale_label,
                    "sheet": result.sheet.value,
                    "views": result.views,
                    "source_kind": result.source_kind,
                    "warnings": result.warnings,
                },
            }

        # fmt == "dxf": write bytes to a temp file and serve
        dxf_fd, dxf_path = tempfile.mkstemp(suffix=".dxf")
        try:
            os.write(dxf_fd, result.dxf_bytes)
        finally:
            os.close(dxf_fd)

        safe_name = effective_part_name.replace(" ", "_").replace("/", "-")
        return FileResponse(
            dxf_path,
            media_type="application/dxf",
            filename=f"{safe_name}.dxf",
            background=BackgroundTask(_unlink_quietly, dxf_path),
        )

    finally:
        # Always clean up the uploaded temp file.
        if tmp_path:
            _unlink_quietly(tmp_path)
