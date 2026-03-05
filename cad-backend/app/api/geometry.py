"""
FastAPI endpoints for geometry generation and export.
Orchestrates validation, geometry building, and file export.
"""
from fastapi import APIRouter, HTTPException, BackgroundTasks, Depends
from fastapi.responses import FileResponse
from app.core.security import get_current_user
from app.models.user import User
from pathlib import Path
import tempfile
import uuid
from datetime import datetime
from typing import Dict, Any
from pydantic import BaseModel

from app.schemas.feature_schema import (
    GeometryGenerationRequest,
    GeometryGenerationResponse,
    PartDefinition,
    ValidationResult,
)
from app.core.validator import validate_part_definition
from app.core.geometry_engine import build_part_geometry
from app.exporters.step_exporter import export_step
from app.exporters.iges_exporter import export_iges


router = APIRouter(prefix="/api/geometry", tags=["geometry"])


# Output directory for generated files
OUTPUT_DIR = Path(tempfile.gettempdir()) / "forgecadneo" / "exports"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


@router.post("/validate", response_model=ValidationResult)
async def validate_part(part_def: PartDefinition, current_user: User = Depends(get_current_user)) -> ValidationResult:
    """
    Validate part definition without generating geometry.
    Fast pre-check before expensive CAD operations.

    Args:
        part_def: PartDefinition to validate

    Returns:
        ValidationResult with errors/warnings
    """
    try:
        result = validate_part_definition(part_def)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Validation error: {str(e)}")


@router.post("/generate", response_model=GeometryGenerationResponse)
async def generate_geometry(request: GeometryGenerationRequest, current_user: User = Depends(get_current_user)) -> GeometryGenerationResponse:
    """
    Generate B-Rep geometry and export to STEP/IGES/STL.

    Process:
    1. Validate part definition
    2. Build B-Rep solid using OCCT
    3. Export to requested formats
    4. Return file paths

    Args:
        request: GeometryGenerationRequest with part_def and export formats

    Returns:
        GeometryGenerationResponse with file paths and validation results
    """
    part_def = request.part_definition

    # Step 1: Validate
    try:
        validation = validate_part_definition(part_def)
        if not validation.valid:
            return GeometryGenerationResponse(
                success=False,
                part_name=part_def.name,
                files={},
                validation=validation,
                errors=validation.errors,
            )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Validation failed: {str(e)}")

    # Step 2: Build geometry
    try:
        shape = build_part_geometry(part_def)
    except Exception as e:
        return GeometryGenerationResponse(
            success=False,
            part_name=part_def.name,
            files={},
            validation=validation,
            errors=[f"Geometry generation failed: {str(e)}"],
        )

    # Step 3: Export to requested formats
    files = {}
    export_errors = []

    # Create unique output directory for this part
    part_id = uuid.uuid4().hex[:8]
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    part_output_dir = OUTPUT_DIR / f"{part_def.name}_{timestamp}_{part_id}"
    part_output_dir.mkdir(parents=True, exist_ok=True)

    for format_name in request.export_formats:
        try:
            if format_name == "step":
                output_path = part_output_dir / f"{part_def.name}.step"
                export_step(shape, output_path, part_def.name)
                # Return HTTP URL instead of file path
                files["step"] = f"/api/geometry/files/{part_output_dir.name}/{part_def.name}.step"

            elif format_name == "iges":
                output_path = part_output_dir / f"{part_def.name}.iges"
                export_iges(shape, output_path, part_def.name)
                files["iges"] = f"/api/geometry/files/{part_output_dir.name}/{part_def.name}.iges"

            elif format_name == "stl":
                # STL tessellation for visualization only
                from app.exporters.stl_exporter import export_stl
                output_path = part_output_dir / f"{part_def.name}.stl"
                export_stl(shape, output_path, quality=request.tessellation_quality)
                # Return HTTP URL for STL viewer
                files["stl"] = f"/api/geometry/files/{part_output_dir.name}/{part_def.name}.stl"

        except Exception as e:
            export_errors.append(f"Export to {format_name} failed: {str(e)}")

    # Step 4: Build response
    success = len(files) > 0

    return GeometryGenerationResponse(
        success=success,
        part_name=part_def.name,
        files=files,
        validation=validation,
        metadata={
            "timestamp": timestamp,
            "part_id": part_id,
            "feature_count": len(part_def.features),
            "warnings": validation.warnings,
        },
        errors=export_errors if export_errors else None,
    )


@router.get("/health")
async def health_check():
    """Health check endpoint"""
    try:
        # Quick OCCT import check
        from OCC.Core.gp import gp_Pnt
        test_point = gp_Pnt(0, 0, 0)

        return {
            "status": "healthy",
            "occt_available": True,
            "output_dir": str(OUTPUT_DIR),
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "occt_available": False,
            "error": str(e),
        }


@router.get("/files/{part_folder}/{filename}")
async def download_file(part_folder: str, filename: str, current_user: User = Depends(get_current_user)):
    """
    Serve generated files (STL, STEP, IGES) for download/preview.

    Args:
        part_folder: Part output directory name (e.g., "comprehensive_shaft_v2_20251215_221529_aed7aa08")
        filename: File name (e.g., "comprehensive_shaft_v2.stl")

    Returns:
        FileResponse with appropriate content type
    """
    file_path = OUTPUT_DIR / part_folder / filename

    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"File not found: {filename}")

    # Security check: ensure file is within OUTPUT_DIR
    try:
        file_path.resolve().relative_to(OUTPUT_DIR.resolve())
    except ValueError:
        raise HTTPException(status_code=403, detail="Access denied")

    # Determine media type based on extension
    media_types = {
        ".stl": "model/stl",
        ".step": "application/step",
        ".stp": "application/step",
        ".iges": "application/iges",
        ".igs": "application/iges",
    }

    suffix = file_path.suffix.lower()
    media_type = media_types.get(suffix, "application/octet-stream")

    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=filename
    )
@router.post("/generate-sample")
async def generate_sample_model(current_user: User = Depends(get_current_user)):
    """
    Generate the Con Rod Cap sample model (User Request).
    """
    try:
        from app.geometry.sample_generator import generate_conn_rod_cap
        
        # Create output directory
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        part_id = uuid.uuid4().hex[:8]
        part_folder = f"sample_conn_rod_{timestamp}_{part_id}"
        part_output_dir = OUTPUT_DIR / part_folder
        part_output_dir.mkdir(parents=True, exist_ok=True)
        
        filename = "conn_rod_cap.step"
        output_path = str(part_output_dir / filename)
        
        success = generate_conn_rod_cap(output_path)
        
        if not success:
            raise HTTPException(status_code=500, detail="Failed to write STEP file")
            
        return {
            "success": True,
            "download_url": f"/api/geometry/files/{part_folder}/{filename}",
            "message": "Sample model generated successfully"
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")
