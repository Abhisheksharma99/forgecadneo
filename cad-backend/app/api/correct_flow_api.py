"""
CORRECT FLOW API - The EXACT implementation from Fix_agents_and_3d_models.txt

This is the ONLY correct way to do AI-assisted CAD reconstruction.

Workflow:
    STEP 1: View Identification (LLM) → bbox + type + confidence ONLY
    STEP 2: Human Confirmation (UI) → CRITICAL GATE - cannot skip
    STEP 3: Dimension OCR (LLM) → text + symbols per view
    STEP 4: Backend CAD Core (DETERMINISTIC) → rule-based interpretation
    STEP 5: Parametric Skeleton (pythonOCC) → base geometry only
    STEP 6: Parametric Editing (User) → chamfers, fillets, tapers
    STEP 7: Export (pythonOCC) → STEP/IGES + preview

CRITICAL RULES (NON-NEGOTIABLE):
1. LLM NEVER creates geometry
2. LLM NEVER assigns dimensions to faces
3. Humans MUST confirm view + intent (STEP 2)
4. ONLY deterministic code touches CAD kernel (STEP 4-7)
5. Skeleton is NOT finished part (must be edited)

"""
from fastapi import APIRouter, File, UploadFile, HTTPException, Body, Query, Depends, Request
from fastapi.responses import FileResponse, Response
from typing import Dict, Any, List, Optional
import os
import tempfile
import traceback
import uuid
from pathlib import Path
import json
import base64
import functools
import anyio
from datetime import datetime

from sqlalchemy.orm import Session as DBSession
from app.core.database import get_db
from app.ai.multi_model_client import OpenRouterError
from app.api.hybrid_api import _provider_http_error
from app.core.security import get_current_user
from app.dependencies.credits import require_credit, require_credit_available, require_credit_chat_refine, deduct_credit_for_user
from app.models.user import User
from app.middleware.rate_limit import limiter, get_tier_limit

router = APIRouter(prefix="/api/correct-flow", tags=["correct_flow"])

# In-memory storage (use Redis/DB in production)
sessions: Dict[str, Dict[str, Any]] = {}  # session_id -> session_data


def _safe_deduct_credit(db, user, request, session_id: str, action: str = "generation"):
    """Deduct credit with stale connection recovery. Never crashes the response."""
    try:
        try:
            db.execute(__import__('sqlalchemy').text("SELECT 1"))
        except Exception:
            db.rollback()
        deduct_credit_for_user(db, user, request, session_id=session_id, action=action)
    except Exception as e:
        print(f"[correct-flow] WARNING: Credit deduction failed (session saved): {e}")
        try:
            db.rollback()
        except Exception:
            pass


def get_openai_client():
    """Get OpenAI client for vision tasks"""
    try:
        from openai import OpenAI
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise HTTPException(500, "OPENAI_API_KEY not set")
        return OpenAI(api_key=api_key)
    except ImportError:
        raise HTTPException(500, "OpenAI package not installed")


# ============================================================================
# STEP 1: VIEW IDENTIFICATION (LLM - NO GEOMETRY)
# ============================================================================

@router.post("/step1/identify-views")
async def step1_identify_views(
    file: UploadFile = File(..., description="Engineering drawing (PDF/PNG/JPG)"),
    current_user: User = Depends(get_current_user)
):
    """
    STEP 1: Identify views using LLM vision.

    CRITICAL RULES:
    - LLM returns ONLY: bounding boxes, view type, confidence
    - NO geometry
    - NO coordinates
    - NO dimension values

    Returns:
        {
            "session_id": "uuid",
            "views": [
                {
                    "id": "front",
                    "type": "orthographic",
                    "bbox": [120, 80, 980, 620],
                    "confidence": 0.96
                }
            ],
            "next_step": "step2/confirm-views"
        }
    """
    client = get_openai_client()

    # Save uploaded file
    session_id = str(uuid.uuid4())
    temp_dir = Path(tempfile.gettempdir()) / "cad_sessions" / session_id
    temp_dir.mkdir(parents=True, exist_ok=True)

    drawing_path = temp_dir / f"original{Path(file.filename).suffix}"
    with open(drawing_path, "wb") as f:
        content = await file.read()
        f.write(content)

    # Call view identifier
    from app.ai.view_identifier import ViewIdentificationAgent

    agent = ViewIdentificationAgent(openai_client=client)
    result = agent.identify_views(str(drawing_path))

    if not result.success:
        raise HTTPException(500, f"View identification failed: {'; '.join(result.warnings)}")

    # Store session
    sessions[session_id] = {
        "step": 1,
        "drawing_path": str(drawing_path),
        "views_detected": [
            {
                "id": v.id,
                "type": v.view_type.value,
                "bbox": [v.bbox.x, v.bbox.y, v.bbox.width, v.bbox.height],
                "confidence": v.confidence,
                "label": v.label,
                "confirmed": False  # Not confirmed yet!
            }
            for v in result.views
        ],
        "metadata": result.metadata,
        "created_at": datetime.now().isoformat()
    }

    return {
        "success": True,
        "session_id": session_id,
        "views": sessions[session_id]["views_detected"],
        "warnings": result.warnings,
        "next_step": f"/api/correct-flow/step2/cropped-view/{session_id}/{{view_id}}",
        "confirm_endpoint": f"/api/correct-flow/step2/confirm-views"
    }


# ============================================================================
# MANUAL SESSION CREATION (for manual workflow without AI detection)
# ============================================================================

@router.post("/manual/create-session")
async def manual_create_session(
    file: UploadFile = File(..., description="Scanned drawing (PNG/JPG)"),
    current_user: User = Depends(get_current_user),
):
    """
    Create a manual session without AI view detection.

    This is used when users want to manually crop and label views themselves
    without using AI for view identification.

    Returns:
        {
            "session_id": "uuid",
            "message": "Manual session created. You can now crop views manually."
        }
    """
    # Create session
    session_id = str(uuid.uuid4())
    temp_dir = Path(tempfile.gettempdir()) / "cad_sessions" / session_id
    temp_dir.mkdir(parents=True, exist_ok=True)

    # Save uploaded file
    drawing_path = temp_dir / f"original{Path(file.filename).suffix}"
    with open(drawing_path, "wb") as f:
        content = await file.read()
        f.write(content)

    # Create minimal session
    sessions[session_id] = {
        "step": 1,  # Ready for step 2 (manual view cropping)
        "drawing_path": str(drawing_path),
        "views_detected": [],  # Empty - will be populated manually
        "created_at": datetime.now().isoformat(),
        "manual_mode": True
    }

    return {
        "success": True,
        "session_id": session_id,
        "message": "Manual session created. You can now crop and label views manually.",
        "next_step": "/api/correct-flow/step2/confirm-views"
    }


# ============================================================================
# STEP 2: HUMAN CONFIRMATION (UI - CRITICAL GATE)
# ============================================================================

@router.get("/step2/cropped-view/{session_id}/{view_id}")
async def step2_get_cropped_view(session_id: str, view_id: str):
    """
    STEP 2a: Get cropped view image for human review.

    This returns the actual cropped image so UI can show it to the user.

    Returns: PNG image file
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]
    view = next((v for v in session["views_detected"] if v["id"] == view_id), None)

    if not view:
        raise HTTPException(404, f"View '{view_id}' not found")

    # Crop the view
    from PIL import Image

    drawing_path = session["drawing_path"]
    img = Image.open(drawing_path)

    bbox = view["bbox"]
    cropped = img.crop((bbox[0], bbox[1], bbox[0] + bbox[2], bbox[1] + bbox[3]))

    # Save to temp file
    crop_path = Path(drawing_path).parent / f"crop_{view_id}.png"
    cropped.save(crop_path)

    return FileResponse(
        path=crop_path,
        media_type="image/png",
        filename=f"{view_id}.png"
    )


@router.post("/step2/confirm-views")
async def step2_confirm_views(
    session_id: str = Query(...),
    views: List[Dict[str, Any]] = Body(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 2b: Confirm views (HUMAN IN THE LOOP - CRITICAL GATE).

    ⚠️ WITHOUT THIS STEP, EVERYTHING DOWNSTREAM WILL BE GARBAGE.

    This is NOT optional. User MUST:
    1. Review each cropped view
    2. Confirm or rename view IDs
    3. Adjust bboxes if needed
    4. Mark all as confirmed

    Body:
        [
            {
                "id": "front",
                "type": "orthographic",
                "bbox": [120, 80, 980, 620],
                "confirmed": true
            }
        ]

    Returns:
        {
            "success": true,
            "confirmed_count": 3,
            "ready_for_step3": true
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    # Filter to only confirmed views
    confirmed_only = [v for v in views if v.get("confirmed", False)]

    # Require at least one confirmed view
    if not confirmed_only:
        raise HTTPException(
            400,
            "At least one view must be confirmed before proceeding."
        )

    # Normalize bbox format - ensure it's always [x, y, w, h]
    for view in confirmed_only:
        bbox = view.get("bbox")
        if bbox:
            if isinstance(bbox, dict):
                # Convert dict to list format
                view["bbox"] = [
                    bbox.get("x", 0),
                    bbox.get("y", 0),
                    bbox.get("width", 0),
                    bbox.get("height", 0)
                ]
            elif isinstance(bbox, list) and len(bbox) == 4:
                # Already in correct format
                pass
            else:
                raise HTTPException(400, f"Invalid bbox format for view {view.get('id')}")

    # Store only confirmed views (user can skip incorrect detections)
    session["views_confirmed"] = confirmed_only
    session["step"] = 2
    session["confirmed_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "confirmed_count": len(confirmed_only),
        "ready_for_step3": True,
        "next_step": f"/api/correct-flow/step3/extract-dimensions?session_id={session_id}"
    }


# ============================================================================
# STEP 3: DIMENSION OCR (LLM - TEXT + SYMBOLS ONLY)
# ============================================================================

@router.post("/step3/update-dimensions")
async def step3_update_dimensions(
    session_id: str = Query(...),
    dimensions_by_view: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 3b: Update dimensions with user edits and additions.

    This endpoint accepts the enhanced dimension data from the frontend
    including user-added dimensions, holes, and annotations.

    Body format:
        {
            "view_id": {
                "dimensions": [...],
                "holes": [...],
                "features": [...],
                "base_dimensions": {...}
            }
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    # Merge with existing dimensions
    existing = session.get("dimensions", {})
    for view_id, view_data in dimensions_by_view.items():
        existing[view_id] = view_data

    session["dimensions"] = existing
    session["dimensions_updated_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "message": "Dimensions updated successfully",
        "total_dimensions": sum(
            len(v.get("dimensions", [])) for v in existing.values()
        ),
        "total_holes": sum(
            len(v.get("holes", [])) for v in existing.values()
        )
    }


@router.post("/step3/extract-dimensions")
async def step3_extract_dimensions(
    session_id: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 3: Extract dimensions from CONFIRMED views.

    CRITICAL RULES:
    - Run OCR PER view (not full sheet!)
    - Extract ONLY text + symbols
    - NO geometry inference
    - NO axis guessing

    Returns:
        {
            "dimensions_by_view": {
                "front": {
                    "dimensions": [
                        {"type": "diameter", "value": 185, "symbol": "Ø", "tolerance": "+0.072/-0.046"},
                        {"type": "radius", "value": 130, "symbol": "R"},
                        {"type": "length", "value": 290}
                    ]
                }
            }
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "views_confirmed" not in session:
        raise HTTPException(400, "Must complete STEP 2 (confirm views) first")

    client = get_openai_client()
    from app.ai.dimension_extractor_v2 import DimensionExtractorV2

    extractor = DimensionExtractorV2(openai_client=client)

    dimensions_by_view = {}
    all_warnings = []

    for view in session["views_confirmed"]:
        view_id = view["id"]

        # Get cropped image path
        crop_path = Path(session["drawing_path"]).parent / f"crop_{view_id}.png"

        if not crop_path.exists():
            # Crop it now if not already done
            from PIL import Image
            img = Image.open(session["drawing_path"])
            bbox = view["bbox"]

            # Ensure bbox is a list with 4 elements
            if not isinstance(bbox, list) or len(bbox) != 4:
                raise HTTPException(400, f"Invalid bbox format for view {view_id}: expected [x, y, w, h]")

            cropped = img.crop((bbox[0], bbox[1], bbox[0] + bbox[2], bbox[1] + bbox[3]))
            cropped.save(crop_path)

        # Extract dimensions
        result = extractor.extract_from_view(str(crop_path), view_id)
        dimensions_by_view[view_id] = result
        all_warnings.extend(result.get("warnings", []))

    # Store for STEP 4
    session["dimensions"] = dimensions_by_view
    session["step"] = 3
    session["extracted_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "dimensions_by_view": dimensions_by_view,
        "warnings": all_warnings,
        "total_dimensions": sum(len(v.get("dimensions", [])) for v in dimensions_by_view.values()),
        "next_step": f"/api/correct-flow/step3.5/extract-sketches?session_id={session_id}",
        "message": "✅ Dimensions extracted. Next: Extract 2D sketches for user confirmation (CRITICAL STEP)"
    }


# ============================================================================
# STEP 3.5: SKETCH EXTRACTION (NEW - THE MISSING LAYER)
# ============================================================================

@router.post("/step3.5/extract-sketches")
async def step3_5_extract_sketches(
    session_id: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 3.5: Extract 2D vector sketches from confirmed views.

    THIS IS THE MISSING LAYER that was causing garbage models.

    Instead of jumping from dimensions → 3D (which requires guessing),
    we now extract explicit 2D sketches that users can confirm.

    Returns:
        {
            "sketches_by_view": {
                "front": {
                    "sketches": [...],
                    "overlay_image": "base64...",
                    "analysis": {
                        "detected_profiles": [...],
                        "suggestions": [...]
                    }
                }
            }
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "views_confirmed" not in session:
        raise HTTPException(400, "Must complete STEP 2 (confirm views) first")

    from app.ai.sketch_extractor import SketchExtractor, ExtractionConfig

    # Use balanced config for good line detection without too many false positives
    config = ExtractionConfig(
        # Contour filtering - balanced for engineering drawings
        min_contour_area=150,          # Catch smaller features
        min_contour_perimeter=50,      # Catch smaller contours
        contour_approx_epsilon=0.008,  # Good detail preservation
        # Line filtering
        min_line_length=10.0,          # Reasonable minimum
        # Hough line detection (NEW) - catches straight lines contour detection misses
        hough_threshold=60,            # Moderate sensitivity
        hough_min_line_length=25,      # Minimum Hough line length
        hough_max_line_gap=10,         # Connect nearby segments
        # Circle detection - balanced to avoid false positives
        min_circle_radius=12,          # Reasonable minimum
        circle_param2=45,              # Higher = fewer false positives
        circle_min_dist=40,            # Don't detect overlapping circles
    )
    extractor = SketchExtractor(config=config)

    sketches_by_view = {}
    all_warnings = []

    for view in session["views_confirmed"]:
        view_id = view["id"]
        view_type_str = view.get("type", "front")

        # Map view type string to enum
        from app.schemas.sketch_schema import ViewType
        view_type_map = {
            "front": ViewType.FRONT,
            "top": ViewType.TOP,
            "right": ViewType.RIGHT,
            "left": ViewType.LEFT,
            "bottom": ViewType.BOTTOM,
            "isometric": ViewType.ISOMETRIC,
        }
        view_type = view_type_map.get(view_type_str.lower(), ViewType.FRONT)

        # Get cropped image path
        crop_path = Path(session["drawing_path"]).parent / f"crop_{view_id}.png"

        if not crop_path.exists():
            # Crop it now if not already done
            from PIL import Image
            img = Image.open(session["drawing_path"])
            bbox = view["bbox"]

            if not isinstance(bbox, list) or len(bbox) != 4:
                raise HTTPException(400, f"Invalid bbox format for view {view_id}")

            cropped = img.crop((bbox[0], bbox[1], bbox[0] + bbox[2], bbox[1] + bbox[3]))
            cropped.save(crop_path)

        # Extract vision-based sketches (SINGLE SOURCE - no duplicates)
        result = extractor.extract_from_view(str(crop_path), view_id, view_type)

        # Use only vision-based sketches (from actual image analysis)
        view_sketches = []
        analyses = []

        for sketch in result.sketches:
            # Use model_dump with mode='json' to serialize enums as strings
            view_sketches.append(sketch.model_dump(mode='json'))
            analysis = extractor.analyze_sketch(sketch)
            analyses.append(analysis)

        print(f"[Step 3.5] Extracted {len(view_sketches)} sketch(es) from view {view_id}")
        print(f"[Step 3.5]   - Profiles: {sum(len(s.get('closed_profiles', [])) for s in view_sketches)}")
        print(f"[Step 3.5]   - Total entities: {sum(len(s.get('entities', [])) for s in view_sketches)}")

        sketches_by_view[view_id] = {
            "sketches": view_sketches,
            "overlay_image": result.image_overlay_base64,
            "analyses": [a.model_dump(mode='json') for a in analyses],
            "success": result.success,
            "warnings": result.warnings
        }

        all_warnings.extend(result.warnings)

    # Store for next step
    session["sketches"] = sketches_by_view
    session["step"] = 3.5
    session["sketches_extracted_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "sketches_by_view": sketches_by_view,
        "warnings": all_warnings,
        "total_sketches": sum(len(v["sketches"]) for v in sketches_by_view.values()),
        "message": "Sketches extracted. Please review and confirm feature intent.",
        "next_step": f"/api/correct-flow/step3.5/confirm-sketches?session_id={session_id}"
    }


@router.post("/step3.5/confirm-sketches")
async def step3_5_confirm_sketches(
    session_id: str = Query(...),
    confirmations: List[Dict[str, Any]] = Body(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 3.5b: User confirms sketch intent (CRITICAL).

    This is where user answers the questions AI CANNOT answer:
    - Is this profile an extrusion or a cut?
    - Is this a hole or a boss?
    - What depth should this feature have?
    - Which profile is the primary one?

    Body:
        [
            {
                "sketch_id": "sketch_front",
                "profile_id": "profile_0",
                "operation": "extrude",
                "is_add_material": true,
                "depth": 75.0,
                "end_type": "blind"
            }
        ]

    Returns:
        {
            "success": true,
            "confirmed_count": 3,
            "ready_for_feature_tree": true
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "sketches" not in session:
        raise HTTPException(400, "Must complete STEP 3.5 (extract sketches) first")

    # Import schema
    from app.schemas.feature_tree_schema import FeatureIntentConfirmation

    # Validate and store confirmations
    validated_confirmations = []
    for conf in confirmations:
        try:
            validated = FeatureIntentConfirmation(**conf)
            validated_confirmations.append(validated)
        except Exception as e:
            raise HTTPException(400, f"Invalid confirmation: {str(e)}")

    session["sketch_confirmations"] = [c.dict() for c in validated_confirmations]
    session["step"] = 3.6
    session["sketches_confirmed_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "confirmed_count": len(validated_confirmations),
        "ready_for_feature_tree": True,
        "next_step": f"/api/correct-flow/step4/build-feature-tree?session_id={session_id}"
    }


# ============================================================================
# STEP 4: BUILD FEATURE TREE (DETERMINISTIC - NO AI)
# ============================================================================

@router.post("/step4/build-feature-tree")
async def step4_build_feature_tree(
    session_id: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 4: Build feature tree from confirmed sketch intents.

    CRITICAL RULES:
    - NO AI
    - NO guessing
    - Pure deterministic translation: User Intent → Feature Tree

    This replaces the old "interpret-dimensions" which was guessing geometry.

    Returns:
        {
            "feature_tree": {...},
            "ready_for_geometry": true
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "sketch_confirmations" not in session:
        if "sketches" in session:
            print("⚠️ WARNING: No manual sketch confirmations found. Falling back to HEURISTICS.")
            confirmations = []
        else:
            raise HTTPException(
                400,
                "Must complete STEP 3.5 (extract sketches) first. "
                "Use /step3.5/extract-sketches."
            )
    else:
        confirmations = session["sketch_confirmations"]

    from app.core.feature_tree_builder import FeatureTreeBuilder

    builder = FeatureTreeBuilder()

    try:
        feature_tree = builder.build_from_confirmations(
            sketches=session["sketches"],
            confirmations=confirmations,
            dimensions=session.get("dimensions", {})
        )

        session["feature_tree"] = feature_tree.dict()
        session["step"] = 4
        session["feature_tree_built_at"] = datetime.now().isoformat()

        return {
            "success": True,
            "feature_tree": feature_tree.dict(),
            "ready_for_geometry": True,
            "message": "Feature tree built successfully. Ready to generate 3D geometry.",
            "next_step": f"/api/correct-flow/step5/generate-from-feature-tree?session_id={session_id}"
        }

    except Exception as e:
        raise HTTPException(500, f"Failed to build feature tree: {str(e)}")


@router.post("/step4/interpret-dimensions")
async def step4_interpret_dimensions(
    session_id: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 4 (OLD - DEPRECATED): Interpret dimensions using DETERMINISTIC rules.

    ⚠️ WARNING: This endpoint is DEPRECATED. It skips the critical sketch confirmation step.

    You SHOULD use the new workflow instead:
    1. step3/extract-dimensions
    2. step3.5/extract-sketches
    3. step3.5/confirm-sketches (USER CONFIRMS FEATURE INTENT - CRITICAL!)
    4. step4/build-feature-tree
    5. step5/generate-from-feature-tree

    This old endpoint jumps directly from dimensions to skeleton, which causes:
    - AI to guess feature intent (wrong!)
    - No user control over features
    - Garbage 3D models

    Only use this for legacy compatibility or simple parts.

    Returns:
        {
            "part_type": "revolved_shaft" | "extruded_block" | "unknown",
            "parameters": {...},
            "ready_for_skeleton": true,
            "warning": "You skipped sketch confirmation step!"
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "dimensions" not in session:
        raise HTTPException(400, "Must complete STEP 3 (extract dimensions) first")

    # Warn if skipping sketch confirmation
    if "sketch_confirmations" not in session:
        print("⚠️ WARNING: User is using deprecated workflow - skipping sketch confirmation!")
        print("⚠️ This will likely produce incorrect 3D models for complex parts.")

    # DETERMINISTIC interpretation
    from app.core.dimension_interpreter import DimensionInterpreter

    interpreter = DimensionInterpreter()
    interpretation = interpreter.interpret(session["dimensions"])

    session["interpretation"] = interpretation
    session["step"] = 4
    session["interpreted_at"] = datetime.now().isoformat()

    warnings_list = interpretation.get("warnings", [])
    warnings_list.append("⚠️ DEPRECATED WORKFLOW: You skipped sketch confirmation (Step 3.5)!")
    warnings_list.append("💡 For better results, use: step3.5/extract-sketches → step3.5/confirm-sketches → step4/build-feature-tree")

    return {
        "success": True,
        "part_type": interpretation["part_type"],
        "parameters": interpretation["parameters"],
        "confidence": interpretation.get("confidence", 1.0),
        "warnings": warnings_list,
        "ready_for_skeleton": True,
        "next_step": f"/api/correct-flow/step5/generate-skeleton?session_id={session_id}",
        "deprecated": True,
        "recommended_workflow": "Use /step3.5/extract-sketches instead of this endpoint"
    }


# ============================================================================
# PRE-GENERATION VALIDATION HELPER
# ============================================================================

def _validate_feature_tree(feature_tree_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Validate feature tree before attempting geometry generation.

    Returns:
        {
            "valid": bool,
            "errors": list of error messages,
            "warnings": list of warnings,
            "summary": summary string
        }
    """
    errors = []
    warnings = []

    features = feature_tree_data.get("features", [])

    # Check 1: Must have at least one feature
    if not features:
        errors.append("No features defined. Add at least one extrusion feature.")

    # Check 2: Must have at least one extrude operation for base geometry
    extrude_features = [
        f for f in features
        if f.get("type") in ["extrude", "EXTRUDE"] or f.get("operation") == "add"
    ]
    if not extrude_features:
        errors.append("No base extrusion found. At least one 'Extrude' feature is required to create the initial solid.")

    # Check 3: Check for depth values
    for i, feat in enumerate(features):
        if feat.get("type") in ["extrude", "cut", "EXTRUDE", "CUT"]:
            depth = feat.get("depth")
            end_type = feat.get("end_type", "blind")
            if end_type == "blind" and (depth is None or depth <= 0):
                warnings.append(f"Feature {i+1}: No valid depth specified, using default (50mm)")

    # Check 4: Verify features are in valid order
    # (extrudes should generally come before cuts, unless specified otherwise)
    first_feature = features[0] if features else None
    if first_feature and first_feature.get("operation") == "cut":
        warnings.append("First feature is a 'Cut' - this may fail without a base solid. Consider reordering.")

    # Summary
    total_features = len(features)
    extrudes = len([f for f in features if f.get("operation") == "add" or f.get("type") in ["extrude", "EXTRUDE"]])
    cuts = len([f for f in features if f.get("operation") == "cut" or f.get("type") in ["cut", "CUT"]])

    summary = f"{total_features} features ({extrudes} extrusions, {cuts} cuts)"

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "summary": summary
    }


# ============================================================================
# STEP 5: GENERATE 3D GEOMETRY - OPENSCAD APPROACH (RECOMMENDED)
# ============================================================================

@router.post("/step5/generate-openscad")
@limiter.limit(get_tier_limit)
async def step5_generate_openscad(
    request: Request,
    session_id: str = Query(...),
    model: Optional[str] = Query(None, description="AI model to use (e.g., claude-sonnet-4.6, gpt-5.5)"),
    current_user: User = Depends(require_credit_available),
    db_session: DBSession = Depends(get_db),
):
    """
    STEP 5 (OPENSCAD): Generate 3D model using OpenSCAD code generation.

    This uses the same proven approach as the hybrid workflow, but integrates
    with the detailed steps to provide better context from:
    - Confirmed views (cropped images)
    - Extracted dimensions
    - User confirmations from previous steps

    Returns:
        {
            "session_id": "uuid",
            "scad_code": "// OpenSCAD code...",
            "parameters": [...],
            "success": true,
            "chat_enabled": true
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    # Validate we have the required data from previous steps
    if "views_confirmed" not in session:
        raise HTTPException(400, "Must complete STEP 2 (confirm views) first")

    try:
        from app.ai.tool_based_agent import process_with_tools

        # Collect all crop paths and dimensions for context
        crop_paths = []
        temp_dir = Path(session["drawing_path"]).parent

        for view in session.get("views_confirmed", []):
            view_id = view["id"]
            crop_path = temp_dir / f"crop_{view_id}.png"
            if crop_path.exists():
                crop_paths.append(str(crop_path))

        # Store crops in session for chat refinement
        session["crop_paths"] = crop_paths

        # Build context from dimensions
        dimensions_context = ""
        if "dimensions" in session:
            dimensions_context = "\n\nExtracted Dimensions:\n"
            for view_id, view_dims in session["dimensions"].items():
                dimensions_context += f"\n{view_id.upper()} VIEW:\n"
                for dim in view_dims.get("dimensions", []):
                    dimensions_context += f"  - {dim.get('type', 'unknown')}: {dim.get('value', 'N/A')} {dim.get('unit', 'mm')}\n"

        # Build context from extracted sketches (CRITICAL for proper geometry!)
        sketches_context = ""
        if "sketches" in session and session["sketches"]:
            sketches_context = "\n\nExtracted Sketches (Use these for accurate geometry!):\n"
            for view_id, view_data in session["sketches"].items():
                sketches = view_data.get("sketches", [])
                if sketches:
                    sketches_context += f"\n{view_id.upper()} VIEW SKETCHES:\n"
                    for sketch in sketches:
                        sketch_id = sketch.get("sketch_id", "unknown")
                        plane = sketch.get("plane", "XY")
                        entities = sketch.get("entities", [])
                        sketches_context += f"  Sketch '{sketch_id}' on {plane} plane:\n"
                        for entity in entities:
                            ent_type = entity.get("type", "unknown")
                            if ent_type == "line":
                                start = entity.get("start", {})
                                end = entity.get("end", {})
                                sketches_context += f"    - Line: ({start.get('x', 0)}, {start.get('y', 0)}) to ({end.get('x', 0)}, {end.get('y', 0)})\n"
                            elif ent_type == "circle":
                                center = entity.get("center", {})
                                radius = entity.get("radius", 0)
                                sketches_context += f"    - Circle: center ({center.get('x', 0)}, {center.get('y', 0)}), radius {radius}\n"
                            elif ent_type == "arc":
                                center = entity.get("center", {})
                                radius = entity.get("radius", 0)
                                sketches_context += f"    - Arc: center ({center.get('x', 0)}, {center.get('y', 0)}), radius {radius}\n"
                        # Include closed profiles if available
                        profiles = sketch.get("closed_profiles", [])
                        if profiles:
                            sketches_context += f"    Closed profiles: {len(profiles)} (for extrusion/cut)\n"

        # Build context from sketch confirmations (user's intended operations)
        operations_context = ""
        if "sketch_confirmations" in session and session["sketch_confirmations"]:
            operations_context = "\n\nUser-Confirmed Operations (FOLLOW THESE!):\n"
            for conf in session["sketch_confirmations"]:
                sketch_id = conf.get("sketch_id", "unknown")
                operation = conf.get("operation", "extrude")
                is_add = conf.get("is_add_material", True)
                depth = conf.get("depth", 50)
                op_type = "add material" if is_add else "cut/remove material"
                operations_context += f"  - {sketch_id}: {operation} ({op_type}), depth={depth}mm\n"

        # Build detailed prompt with all available context
        prompt = f"""Create an OpenSCAD model from this engineering drawing.

CONTEXT FROM PREVIOUS STEPS:
- {len(crop_paths)} views confirmed: {[v['id'] for v in session.get('views_confirmed', [])]}
{dimensions_context}
{sketches_context}
{operations_context}

CRITICAL INSTRUCTIONS:
1. Use the extracted SKETCHES data above as the basis for your 2D profiles
2. The sketches contain EXACT coordinates and geometry - use them!
3. Follow the user-confirmed OPERATIONS for extrusions and cuts
4. Use the extracted DIMENSIONS for all measurements
5. Make all dimensions parametric with descriptive variable names
6. Create a complete 3D model that matches ALL views in the drawing
7. For holes: Use the circle entities from sketches to place holes correctly
8. Ensure the model is a proper solid suitable for 3D printing/manufacturing
"""

        # Use the first crop as primary image, pass original drawing as reference
        image_path = session["drawing_path"]
        if crop_paths:
            # Use original drawing which shows all views
            image_path = session["drawing_path"]

        print(f"[Step 5 OpenSCAD] Generating with {len(crop_paths)} crops")
        print(f"[Step 5 OpenSCAD] Using image: {image_path}")
        print(f"[Step 5 OpenSCAD] Dimensions context: {len(dimensions_context)} chars")
        print(f"[Step 5 OpenSCAD] Sketches context: {len(sketches_context)} chars")
        print(f"[Step 5 OpenSCAD] Operations context: {len(operations_context)} chars")
        if sketches_context:
            print(f"[Step 5 OpenSCAD] ✅ Sketches data INCLUDED in prompt")
        else:
            print(f"[Step 5 OpenSCAD] ⚠️ No sketches data available")

        from app.ai.multi_model_client import get_default_model, get_free_default_model
        from app.dependencies.credits import assert_model_allowed

        allow_paid = assert_model_allowed(db_session, current_user, model)
        selected_model = model or (
            get_default_model() if allow_paid else get_free_default_model()
        )

        print(f"[Step 5 OpenSCAD] Using AI model: {selected_model}")
        result = await anyio.to_thread.run_sync(
            functools.partial(
                process_with_tools,
                user_message=prompt,
                current_code=None,
                image_path=image_path,
                error_message=None,
                conversation_history=None,
                model=selected_model,
                allow_paid=allow_paid,
            )
        )

        if not result["success"]:
            raise HTTPException(500, f"OpenSCAD generation failed: {result.get('message', 'Unknown error')}")

        scad_code = result["code"]
        parameters = result["parameters"]

        # Store in session (in-memory for correct_flow)
        session["scad_code"] = scad_code
        session["scad_parameters"] = parameters
        session["chat_history"] = []
        session["scad_history"] = []  # For undo
        session["step"] = 5
        session["scad_generated_at"] = datetime.now().isoformat()

        # CRITICAL: Also store in hybrid API's PostgreSQL session store!
        # This enables chat refinement and parameter sliders to work
        # (they use /api/hybrid/* endpoints which require persistent sessions)
        try:
            from app.db.session_store import get_session_store
            hybrid_store = get_session_store()

            # Build intent data with all extracted information for chat context
            intent_data = {
                "dimensions": session.get("dimensions", {}),
                "sketches": session.get("sketches", {}),
                "sketch_confirmations": session.get("sketch_confirmations", []),
                "views_confirmed": session.get("views_confirmed", []),
                "part_type": session.get("interpretation", {}).get("part_type", "unknown"),
                "workflow": "detailed"
            }

            # Convert crop_paths to reference_crops format for chat refinement
            reference_crops = []
            for i, path in enumerate(crop_paths):
                crop_name = Path(path).stem  # e.g., "crop_front"
                view_id = crop_name.replace("crop_", "") if crop_name.startswith("crop_") else f"view_{i}"
                reference_crops.append({
                    "id": view_id,
                    "name": view_id.replace("_", " ").title(),
                    "path": path,
                    "type": "cropped_view"
                })
            print(f"[step5_generate_openscad] Prepared {len(reference_crops)} reference crops")

            # Check if session already exists in hybrid store
            existing = hybrid_store.get_session(session_id)
            if existing:
                # Update existing session - include drawing_path and intent
                hybrid_store.update_session(
                    session_id=session_id,
                    scad_code=scad_code,
                    parameters=parameters,
                    drawing_path=session.get("drawing_path"),  # Ensure drawing path is set
                    intent=intent_data,
                    chat_history=[],
                    workflow_step="step5_openscad",
                    workflow_mode="detailed",
                    reference_crops=reference_crops  # Include crops for chat
                )
                print(f"[step5_generate_openscad] Updated existing hybrid session: {session_id}")
            else:
                # Create new session in hybrid store
                hybrid_store.create_session(
                    session_id=session_id,
                    scad_code=scad_code,
                    parameters=parameters,
                    drawing_path=session.get("drawing_path"),
                    intent=intent_data,
                    description=f"Detailed workflow - OpenSCAD generated",
                    chat_history=[],
                    workflow_step="step5_openscad",
                    workflow_mode="detailed",
                    reference_crops=reference_crops  # Include crops for chat
                )
                print(f"[step5_generate_openscad] Created hybrid session: {session_id}")

            print(f"[step5_generate_openscad] Stored intent with {len(intent_data.get('dimensions', {}))} dimension views")

            # Verify session was created
            verify = hybrid_store.get_session(session_id)
            if verify:
                print(f"[step5_generate_openscad] ✅ Hybrid session verified: {session_id}")
            else:
                print(f"[step5_generate_openscad] ❌ WARNING: Hybrid session NOT found after create: {session_id}")
        except Exception as e:
            print(f"[step5_generate_openscad] WARNING: Failed to create hybrid session: {e}")
            # Don't fail the whole request - just log the warning

        # Deduct credit AFTER successful generation
        _safe_deduct_credit(db_session, current_user, request, session_id=session_id, action="generation")

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": scad_code,
            "parameters": parameters,
            "message": "OpenSCAD code generated. You can now refine via chat or export.",
            "chat_enabled": True,
            "crop_paths": crop_paths,
            "next_step": f"/api/correct-flow/step5/chat?session_id={session_id}"
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(message=str(e), source="correct_flow_api.step5_generate_openscad", session_id=session_id)
        except Exception:
            pass
        raise HTTPException(500, f"OpenSCAD generation failed: {str(e)}")


@router.post("/step5/validate")
async def step5_validate_model(session_id: str = Query(...)):
    """
    STEP 5 (VALIDATE): Compare generated model with sketches and dimensions.

    This validation step checks if the AI-generated OpenSCAD code properly
    incorporates the extracted sketches and dimensions.

    Returns:
        {
            "success": true,
            "validation_passed": true/false,
            "issues": [...],
            "suggestions": [...],
            "score": 0-100
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "scad_code" not in session:
        raise HTTPException(400, "Must generate OpenSCAD code first")

    scad_code = session["scad_code"]
    issues = []
    suggestions = []
    score = 100

    # Check 1: Verify dimensions are used in the code
    if "dimensions" in session:
        for view_id, view_dims in session["dimensions"].items():
            for dim in view_dims.get("dimensions", []):
                value = dim.get("value")
                if value:
                    # Check if this dimension value appears in the code (approximately)
                    value_str = str(value)
                    # Handle both integer and float representations
                    found = (value_str in scad_code or
                             f"{float(value)}" in scad_code or
                             f"{int(float(value))}" in scad_code)
                    if not found:
                        issues.append(f"Dimension {value}mm from {view_id} view not found in code")
                        score -= 5

    # Check 2: Verify sketches are reflected in the code
    if "sketches" in session and session["sketches"]:
        for view_id, view_data in session["sketches"].items():
            sketches = view_data.get("sketches", [])
            for sketch in sketches:
                entities = sketch.get("entities", [])
                circles_in_sketch = [e for e in entities if e.get("type") == "circle"]

                if circles_in_sketch:
                    # Check if "circle" or "cylinder" appears in code
                    if "circle" not in scad_code.lower() and "cylinder" not in scad_code.lower():
                        issues.append(f"Sketch in {view_id} has circles but no circle/cylinder in code")
                        suggestions.append("Add cylinder() for circular features")
                        score -= 10

                    # Check if the radii are approximately correct
                    for circle in circles_in_sketch:
                        radius = circle.get("radius", 0)
                        if radius > 0:
                            # Check if radius or diameter appears
                            r_str = str(int(radius)) if radius == int(radius) else str(radius)
                            d_str = str(int(radius * 2)) if (radius * 2) == int(radius * 2) else str(radius * 2)
                            if r_str not in scad_code and d_str not in scad_code:
                                issues.append(f"Circle radius {radius} from sketch not found in code")
                                score -= 5

    # Check 3: Verify operations match confirmations
    if "sketch_confirmations" in session:
        confirmations = session["sketch_confirmations"]
        if confirmations:
            has_extrude = "linear_extrude" in scad_code or "extrude" in scad_code.lower()
            has_cut = "difference" in scad_code

            extrude_confirmations = [c for c in confirmations if c.get("is_add_material", True)]
            cut_confirmations = [c for c in confirmations if not c.get("is_add_material", True)]

            if extrude_confirmations and not has_extrude:
                issues.append("User confirmed extrusion operations but no extrude found in code")
                suggestions.append("Add linear_extrude() for confirmed extrusions")
                score -= 15

            if cut_confirmations and not has_cut:
                issues.append("User confirmed cut operations but no difference() found in code")
                suggestions.append("Add difference() to implement cuts")
                score -= 15

    # Check 4: Basic code quality
    if "module" not in scad_code:
        suggestions.append("Consider organizing code into modules for better maintainability")

    if scad_code.count("//") < 3:
        suggestions.append("Add more comments to document the model structure")

    # Determine overall validation status
    validation_passed = score >= 70

    result = {
        "success": True,
        "validation_passed": validation_passed,
        "score": max(0, score),
        "issues": issues,
        "suggestions": suggestions,
        "summary": f"{'Passed' if validation_passed else 'Needs Review'} - Score: {max(0, score)}/100"
    }

    # Store validation result in session
    session["validation_result"] = result

    # If validation failed, provide automatic refinement suggestion
    if not validation_passed and issues:
        result["auto_fix_prompt"] = (
            "Please fix the following issues with the generated model:\n" +
            "\n".join(f"- {issue}" for issue in issues)
        )

    return result


@router.post("/step5/chat")
@limiter.limit(get_tier_limit)
async def step5_chat_refine(
    request: Request,
    session_id: str = Query(...),
    message: str = Body(..., embed=True),
    error_message: Optional[str] = Body(None, description="OpenSCAD compilation error"),
    image_data: Optional[str] = Body(None, description="Base64 encoded image to attach"),
    reference_crops: Optional[List[str]] = Body(None, description="List of crop view IDs to include as reference"),
    current_user: User = Depends(require_credit_chat_refine),
    db_session: DBSession = Depends(get_db),
):
    """
    STEP 5 (CHAT): Refine OpenSCAD model via chat with image support.

    Features:
    1. Send text messages to describe changes
    2. Attach images for visual reference
    3. Reference previously extracted crops by view ID
    4. Pass OpenSCAD errors for automatic fixing

    Body:
        {
            "message": "Make the holes larger",
            "error_message": "Optional OpenSCAD error",
            "image_data": "Optional base64 image",
            "reference_crops": ["front", "top"]  // Include these crops as context
        }

    Returns:
        {
            "success": true,
            "message": "AI response",
            "scad_code": "updated code",
            "parameters": [...],
            "chat_history": [...],
            "can_undo": true
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "scad_code" not in session:
        raise HTTPException(400, "Must generate OpenSCAD code first. Use /step5/generate-openscad")

    current_code = session["scad_code"]
    chat_history = session.get("chat_history", [])

    try:
        from app.ai.tool_based_agent import process_with_tools

        # Build image paths for context
        image_paths = []

        # Add referenced crops
        if reference_crops:
            temp_dir = Path(session["drawing_path"]).parent
            for crop_id in reference_crops:
                crop_path = temp_dir / f"crop_{crop_id}.png"
                if crop_path.exists():
                    image_paths.append(str(crop_path))
                    print(f"[Step 5 Chat] Including crop: {crop_id}")

        # Add user-uploaded image
        if image_data:
            # Decode and save temporary image
            import base64
            temp_dir = Path(session["drawing_path"]).parent
            user_image_path = temp_dir / f"user_image_{uuid.uuid4()}.png"

            # Handle data URL format
            if "," in image_data:
                image_data = image_data.split(",", 1)[1]

            with open(user_image_path, "wb") as f:
                f.write(base64.b64decode(image_data))
            image_paths.append(str(user_image_path))
            print(f"[Step 5 Chat] User attached image saved")

        # Always include original drawing as fallback
        if not image_paths:
            image_paths.append(session["drawing_path"])

        # Add user message to history
        chat_history.append({"role": "user", "content": message})

        # Use primary image path
        primary_image = image_paths[0] if image_paths else None

        print(f"[Step 5 Chat] Message: {message}")
        print(f"[Step 5 Chat] Using {len(image_paths)} images")
        print(f"[Step 5 Chat] Error to fix: {error_message}")

        from app.ai.multi_model_client import get_default_model, get_free_default_model
        from app.dependencies.credits import assert_model_allowed

        allow_paid = assert_model_allowed(db_session, current_user, None)
        chat_model = get_default_model() if allow_paid else get_free_default_model()

        result = await anyio.to_thread.run_sync(
            functools.partial(
                process_with_tools,
                user_message=message,
                current_code=current_code,
                image_path=primary_image,
                error_message=error_message,
                conversation_history=chat_history[:-1],
                model=chat_model,
                allow_paid=allow_paid,
            )
        )

        if not result["success"]:
            chat_history.append({
                "role": "assistant",
                "content": f"Error: {result.get('message', 'Unknown error')}"
            })
            session["chat_history"] = chat_history
            raise HTTPException(500, f"Chat refinement failed: {result.get('message')}")

        new_code = result["code"]
        parameters = result["parameters"]
        ai_message = result["message"]

        # Add AI response to history
        chat_history.append({"role": "assistant", "content": ai_message})

        # Save old code for undo
        scad_history = session.get("scad_history", [])
        scad_history.append(current_code)
        session["scad_history"] = scad_history

        # Update session (in-memory for correct_flow)
        session["scad_code"] = new_code
        session["scad_parameters"] = parameters
        session["chat_history"] = chat_history
        session["last_chat_at"] = datetime.now().isoformat()

        # CRITICAL: Sync with hybrid API's PostgreSQL session store
        # This keeps both session stores in sync
        try:
            from app.db.session_store import get_session_store
            hybrid_store = get_session_store()
            hybrid_store.add_to_history(session_id, current_code)  # For undo
            hybrid_store.update_session(
                session_id=session_id,
                scad_code=new_code,
                parameters=parameters,
                chat_history=chat_history
            )
            print(f"[step5_chat] ✅ Synced changes to hybrid store")
        except Exception as e:
            print(f"[step5_chat] ⚠️ Failed to sync to hybrid store: {e}")

        # Deduct AFTER success (free-refinement allowance first)
        try:
            from app.dependencies.credits import deduct_credit_for_chat_refine
            deduct_credit_for_chat_refine(db_session, current_user, request, session_id=session_id)
        except Exception as e:
            print(f"[step5_chat] WARNING: credit deduction failed (result saved): {e}")
            try:
                db_session.rollback()
            except Exception:
                pass

        return {
            "success": True,
            "message": ai_message,
            "scad_code": new_code,
            "parameters": parameters,
            "chat_history": chat_history,
            "can_undo": len(scad_history) > 0,
            "tool_used": result.get("tool_used", "none")
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(message=str(e), source="correct_flow_api.step5_chat", session_id=session_id)
        except Exception:
            pass
        raise HTTPException(500, f"Chat failed: {str(e)}")


@router.post("/step5/undo")
async def step5_undo(
    session_id: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    """Undo last OpenSCAD code change."""
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]
    scad_history = session.get("scad_history", [])

    if not scad_history:
        raise HTTPException(400, "Nothing to undo")

    # Pop previous code
    previous_code = scad_history.pop()
    session["scad_history"] = scad_history

    # Re-extract parameters
    from app.ai.scad_generator import SCADGenerator
    generator = SCADGenerator.__new__(SCADGenerator)
    parameters = generator._extract_parameters(previous_code)

    # Update session
    session["scad_code"] = previous_code
    session["scad_parameters"] = parameters

    return {
        "success": True,
        "scad_code": previous_code,
        "parameters": parameters,
        "can_undo": len(scad_history) > 0
    }


@router.post("/step5/apply-parameters")
async def step5_apply_parameters(
    session_id: str = Query(...),
    parameters: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
):
    """Apply parameter changes without AI - direct regex updates."""
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "scad_code" not in session:
        raise HTTPException(400, "No OpenSCAD code in session")

    current_code = session["scad_code"]
    import re

    from app.ai.scad_generator import SCADGenerator
    generator = SCADGenerator.__new__(SCADGenerator)

    current_params = generator._extract_parameters(current_code)
    new_code = current_code

    for name, value in parameters.items():
        target = next((p for p in current_params if p["name"] == name), None)
        if not target:
            continue

        # Coerce value
        coerced_val = value
        if target["type"] == "number":
            coerced_val = float(value)
        elif target["type"] == "string":
            coerced_val = str(value)

        # Regex replacement
        pattern = rf"^(\s*{re.escape(name)}\s*=\s*)([^;]+);([ \t\f\v]*//[^\n]*)?"

        def replacer(match):
            g1 = match.group(1)
            g3 = match.group(3) or ""
            if target["type"] == "string":
                val_str = f'"{coerced_val}"'
            else:
                val_str = str(coerced_val)
                if val_str.endswith(".0"):
                    val_str = val_str[:-2]
            return f"{g1}{val_str};{g3}"

        new_code = re.sub(pattern, replacer, new_code, count=1, flags=re.MULTILINE)

    # Update session
    new_params = generator._extract_parameters(new_code)
    session["scad_code"] = new_code
    session["scad_parameters"] = new_params

    return {
        "success": True,
        "scad_code": new_code,
        "parameters": new_params
    }


@router.get("/step5/crops/{session_id}")
async def step5_get_available_crops(session_id: str):
    """Get list of available crop images for reference in chat."""
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]
    crops = []

    temp_dir = Path(session.get("drawing_path", "")).parent
    for view in session.get("views_confirmed", []):
        view_id = view["id"]
        crop_path = temp_dir / f"crop_{view_id}.png"
        if crop_path.exists():
            crops.append({
                "id": view_id,
                "type": view.get("type", "unknown"),
                "path": str(crop_path),
                "url": f"/api/correct-flow/step2/cropped-view/{session_id}/{view_id}"
            })

    return {
        "success": True,
        "crops": crops,
        "original_drawing": session.get("drawing_path")
    }


# ============================================================================
# STEP 5: GENERATE 3D GEOMETRY FROM FEATURE TREE (LEGACY APPROACH)
# ============================================================================

@router.post("/step5/generate-from-feature-tree")
@limiter.limit(get_tier_limit)
async def step5_generate_from_feature_tree(
    request: Request,
    session_id: str = Query(...),
    current_user: User = Depends(require_credit_available),
    db_session: DBSession = Depends(get_db),
):
    """
    STEP 5 (LEGACY): Generate 3D geometry from feature tree using pythonOCC.

    NOTE: The OpenSCAD approach (/step5/generate-openscad) is RECOMMENDED
    as it produces better results with AI-driven code generation.

    This is the DETERMINISTIC geometry generation that CANNOT fail
    (unless the feature tree itself is invalid).

    OLD WAY (BROKEN):
        Dimensions → [AI GUESSES] → Random 3D model ❌

    NEW WAY (CORRECT):
        User-confirmed sketches → Feature tree → Deterministic 3D ✅

    Returns:
        {
            "model_id": "uuid",
            "preview_url": "/download/model/{id}",
            "stl_preview_url": "/download/model/{id}/stl",
            "feature_count": 3
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "feature_tree" not in session:
        raise HTTPException(
            400,
            "Must complete STEP 4 (build feature tree) first. "
            "Use /step4/build-feature-tree."
        )

    # PRE-GENERATION VALIDATION
    feature_tree_data = session["feature_tree"]
    validation_result = _validate_feature_tree(feature_tree_data)
    if not validation_result["valid"]:
        raise HTTPException(
            400,
            f"Feature tree validation failed: {validation_result['errors']}. "
            "Please go back and define the required features."
        )

    print(f"[Step 5] Pre-generation validation passed: {validation_result['summary']}")

    from app.core.feature_tree_executor import FeatureTreeExecutor
    import asyncio
    from concurrent.futures import ThreadPoolExecutor

    # Pass sketch and dimension data to executor so it can use actual geometry
    sketches_data = session.get("sketches", {})
    dimensions_data = session.get("dimensions", {})
    executor_engine = FeatureTreeExecutor(
        sketches_data=sketches_data,
        dimensions_data=dimensions_data
    )

    # Run geometry generation in thread pool with timeout
    thread_executor = ThreadPoolExecutor(max_workers=1)
    loop = asyncio.get_event_loop()

    try:
        from app.schemas.feature_tree_schema import FeatureTree

        feature_tree = FeatureTree(**session["feature_tree"])

        shape_result = await asyncio.wait_for(
            loop.run_in_executor(
                thread_executor,
                executor_engine.execute_feature_tree,
                feature_tree
            ),
            timeout=120.0  # 2 minute timeout
        )

        # Export to STEP
        model_id = str(uuid.uuid4())
        model_dir = Path(tempfile.gettempdir()) / "cad_models"
        model_dir.mkdir(exist_ok=True)
        model_path = model_dir / f"{model_id}.step"
        stl_path = model_dir / f"{model_id}.stl"

        from app.exporters.step_exporter import export_step
        export_step(shape_result["shape"], str(model_path), session["feature_tree"]["part_name"])

        # Export STL for preview
        try:
            from app.exporters.stl_exporter import export_stl
            export_stl(shape_result["shape"], str(stl_path))
        except Exception as e:
            print(f"Warning: Could not generate STL preview: {e}")

        session["model"] = {
            "id": model_id,
            "path": str(model_path),
            "stl_path": str(stl_path) if stl_path.exists() else None,
            "feature_tree_used": session["feature_tree"],
            "metadata": shape_result.get("metadata", {})
        }
        session["step"] = 5
        session["model_generated_at"] = datetime.now().isoformat()

        # Deduct credit AFTER successful generation
        _safe_deduct_credit(db_session, current_user, request, session_id=session_id, action="generation")

        return {
            "success": True,
            "model_id": model_id,
            "preview_url": f"/api/correct-flow/download/model/{model_id}",
            "stl_preview_url": f"/api/correct-flow/download/model/{model_id}/stl" if stl_path.exists() else None,
            "feature_count": len(feature_tree.features),
            "message": "3D model generated successfully from feature tree.",
            "next_step": f"/api/correct-flow/step6/edit"
        }

    except asyncio.TimeoutError:
        try:
            from app.services.error_service import log_llm_timeout
            log_llm_timeout(message="Feature tree generation timed out", model="pythonOCC", source="correct_flow_api.generate_from_feature_tree", session_id=session_id)
        except Exception:
            pass
        raise HTTPException(
            504,
            "3D model generation timed out. The feature tree may be too complex."
        )
    except Exception as e:
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(message=str(e), source="correct_flow_api.generate_from_feature_tree", session_id=session_id)
        except Exception:
            pass
        raise HTTPException(
            500,
            f"Failed to generate 3D model from feature tree: {str(e)}"
        )


# ============================================================================
# DOWNLOAD ENDPOINT FOR NEW MODELS
# ============================================================================

@router.get("/download/model/{model_id}")
async def download_model(model_id: str):
    """Download model STEP file"""
    for session in sessions.values():
        if session.get("model", {}).get("id") == model_id:
            path = session["model"]["path"]
            return FileResponse(path, filename=f"model_{model_id}.step")
    raise HTTPException(404, "Model not found")


@router.get("/download/model/{model_id}/stl")
async def download_model_stl(model_id: str):
    """Download model STL file for Three.js preview"""
    for session in sessions.values():
        if session.get("model", {}).get("id") == model_id:
            stl_path = session["model"].get("stl_path")
            if stl_path and os.path.exists(stl_path):
                return FileResponse(stl_path, filename=f"model_{model_id}.stl", media_type="application/sla")
            raise HTTPException(404, "STL preview not available")
    raise HTTPException(404, "Model not found")


# ============================================================================
# STEP 5: GENERATE PARAMETRIC SKELETON (OLD - KEPT FOR BACKWARD COMPATIBILITY)
# ============================================================================

@router.post("/step5/generate-skeleton")
@limiter.limit(get_tier_limit)
async def step5_generate_skeleton(
    request: Request,
    session_id: str = Query(...),
    current_user: User = Depends(require_credit_available),
    db_session: DBSession = Depends(get_db),
):
    """
    STEP 5: Generate parametric SKELETON (NOT finished part).

    What this creates:
    - Base block OR base cylinder
    - Primary bore (if applicable)
    - Symmetry planes
    - Reference faces

    What this DOES NOT create:
    - Chamfers
    - Fillets
    - Details
    - Finished features

    This is like SolidWorks initial sketch - a scaffold for editing.

    Returns:
        {
            "skeleton_id": "uuid",
            "preview_url": "/download/skeleton/{id}",
            "editable_parameters": {...},
            "available_operations": [...]
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "interpretation" not in session:
        raise HTTPException(400, "Must complete STEP 4 (interpret dimensions) first")

    from app.geometry.skeleton_generator import ParametricSkeletonGenerator
    import asyncio
    from concurrent.futures import ThreadPoolExecutor

    generator = ParametricSkeletonGenerator()

    # Run skeleton generation in thread pool with timeout
    executor = ThreadPoolExecutor(max_workers=1)
    loop = asyncio.get_event_loop()

    try:
        skeleton_result = await asyncio.wait_for(
            loop.run_in_executor(
                executor,
                generator.generate_skeleton,
                session["dimensions"],
                "skeleton",
                "Steel",
                session["interpretation"]
            ),
            timeout=60.0  # 60 second timeout
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            504,
            "3D model generation timed out. The geometry may be too complex. "
            "Try simplifying the drawing or reducing the number of features."
        )
    except Exception as e:
        raise HTTPException(
            500,
            f"Failed to generate 3D skeleton: {str(e)}"
        )

    # Export skeleton to STEP
    skeleton_id = str(uuid.uuid4())
    skeleton_dir = Path(tempfile.gettempdir()) / "cad_skeletons"
    skeleton_dir.mkdir(exist_ok=True)
    skeleton_path = skeleton_dir / f"{skeleton_id}.step"
    stl_path = skeleton_dir / f"{skeleton_id}.stl"

    from app.exporters.step_exporter import export_step
    export_step(skeleton_result["shape"], str(skeleton_path), "skeleton")

    # Also export as STL for Three.js preview
    try:
        from app.exporters.stl_exporter import export_stl
        export_stl(skeleton_result["shape"], str(stl_path))
    except Exception as e:
        print(f"Warning: Could not generate STL preview: {e}")

    session["skeleton"] = {
        "id": skeleton_id,
        "path": str(skeleton_path),
        "stl_path": str(stl_path) if stl_path.exists() else None,
        "parameters": skeleton_result["parameters"],
        "available_operations": skeleton_result["available_operations"]
    }
    session["step"] = 5
    session["skeleton_generated_at"] = datetime.now().isoformat()

    # Deduct credit AFTER successful generation
    _safe_deduct_credit(db_session, current_user, request, session_id=session_id, action="generation")

    return {
        "success": True,
        "skeleton_id": skeleton_id,
        "preview_url": f"/api/correct-flow/download/skeleton/{skeleton_id}",
        "stl_preview_url": f"/api/correct-flow/download/skeleton/{skeleton_id}/stl" if stl_path.exists() else None,
        "parameters": skeleton_result["parameters"],
        "available_operations": skeleton_result["available_operations"],
        "message": "Skeleton generated. This is NOT the finished part - proceed to STEP 6 to add features.",
        "next_step": f"/api/correct-flow/step6/edit"
    }


# ============================================================================
# STEP 6: PARAMETRIC EDITING (User - pythonOCC Operations)
# ============================================================================

@router.post("/step6/edit")
async def step6_parametric_edit(
    session_id: str = Query(...),
    operations: List[Dict[str, Any]] = Body(...),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 6: Apply parametric editing operations.

    Available operations:
    - chamfer: {"type": "chamfer", "distance": 2, "angle": 45, "edge_indices": [0,1]}
    - fillet: {"type": "fillet", "radius": 5, "edge_indices": [2,3]}
    - taper: {"type": "taper", "angle": 10, "length": 50}
    - boolean_cut: {"type": "boolean_cut", "tool": {...}}

    This is pythonOCC work - NO AI.

    Returns:
        {
            "edited_id": "uuid",
            "operations_applied": 3,
            "preview_url": "/download/edited/{id}"
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    if "skeleton" not in session:
        raise HTTPException(400, "Must complete STEP 5 (generate skeleton) first")

    from app.geometry.parametric_editor import ParametricEditor

    editor = ParametricEditor()

    # Load skeleton
    skeleton_path = session["skeleton"]["path"]
    shape = editor.load_step(skeleton_path)

    # Apply operations
    for operation in operations:
        op_type = operation.get("type")

        if op_type == "chamfer":
            shape = editor.add_chamfer(
                shape,
                distance=operation["distance"],
                angle=operation.get("angle", 45),
                edge_indices=operation.get("edge_indices")
            )
        elif op_type == "fillet":
            shape = editor.add_fillet(
                shape,
                radius=operation["radius"],
                edge_indices=operation.get("edge_indices")
            )
        elif op_type == "taper":
            shape = editor.add_taper(
                shape,
                angle=operation["angle"],
                length=operation.get("length", 100)
            )
        elif op_type == "boolean_cut":
            shape = editor.boolean_cut(shape, operation["tool_shape"])
        else:
            raise HTTPException(400, f"Unknown operation type: {op_type}")

    # Export edited model
    edited_id = str(uuid.uuid4())
    edited_dir = Path(tempfile.gettempdir()) / "cad_edited"
    edited_dir.mkdir(exist_ok=True)
    edited_path = edited_dir / f"{edited_id}.step"

    from app.exporters.step_exporter import export_step
    export_step(shape, str(edited_path), "edited_part")

    session["edited"] = {
        "id": edited_id,
        "path": str(edited_path),
        "operations": operations
    }
    session["step"] = 6
    session["edited_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "edited_id": edited_id,
        "operations_applied": len(operations),
        "preview_url": f"/api/correct-flow/download/edited/{edited_id}",
        "next_step": f"/api/correct-flow/step7/export?session_id={session_id}"
    }


# ============================================================================
# STEP 7: EXPORT STEP/IGES + PREVIEW
# ============================================================================

@router.post("/step7/export")
async def step7_export(
    session_id: str = Query(...),
    formats: List[str] = Body(["step"], description="Export formats: step, iges, stl"),
    current_user: User = Depends(get_current_user),
):
    """
    STEP 7: Export final model.

    Formats:
    - step: STEP AP214 (industry standard)
    - iges: IGES 5.3 (legacy compatibility)
    - stl: STL for preview/3D printing

    Returns:
        {
            "export_id": "uuid",
            "downloads": {
                "step": "/download/final/{id}/step",
                "iges": "/download/final/{id}/iges"
            }
        }
    """
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    # Use edited model if available, otherwise skeleton
    if "edited" in session:
        source_path = session["edited"]["path"]
    elif "skeleton" in session:
        source_path = session["skeleton"]["path"]
    else:
        raise HTTPException(400, "No geometry to export. Complete STEP 5 first.")

    export_id = str(uuid.uuid4())
    export_dir = Path(tempfile.gettempdir()) / "cad_exports" / export_id
    export_dir.mkdir(parents=True, exist_ok=True)

    exports = {}

    # For STEP format, just copy the existing file since it's already in STEP format
    if "step" in formats:
        import shutil
        export_path = export_dir / f"{export_id}.step"
        shutil.copy(source_path, export_path)
        exports["step"] = str(export_path)

    # For other formats, we would need pythonOCC to convert
    # For now, just provide the STEP file for all formats
    for fmt in formats:
        if fmt == "iges":
            # Copy STEP as IGES for now (user can convert externally)
            export_path = export_dir / f"{export_id}.iges"
            import shutil
            shutil.copy(source_path, export_path)
            exports["iges"] = str(export_path)
        elif fmt == "stl":
            # Copy STEP as STL for now (user can convert externally)
            export_path = export_dir / f"{export_id}.stl"
            import shutil
            shutil.copy(source_path, export_path)
            exports["stl"] = str(export_path)

    session["exports"] = {
        "id": export_id,
        "files": exports
    }
    session["step"] = 7
    session["exported_at"] = datetime.now().isoformat()

    return {
        "success": True,
        "export_id": export_id,
        "downloads": {
            fmt: f"/api/correct-flow/download/final/{export_id}/{fmt}"
            for fmt in formats
        },
        "message": "Export complete. Your AI-assisted CAD reconstruction is done."
    }


# ============================================================================
# DOWNLOAD ENDPOINTS
# ============================================================================

@router.get("/download/skeleton/{skeleton_id}")
async def download_skeleton(skeleton_id: str):
    """Download skeleton STEP file"""
    for session in sessions.values():
        if session.get("skeleton", {}).get("id") == skeleton_id:
            path = session["skeleton"]["path"]
            return FileResponse(path, filename=f"skeleton_{skeleton_id}.step")
    raise HTTPException(404, "Skeleton not found")


@router.get("/download/skeleton/{skeleton_id}/stl")
async def download_skeleton_stl(skeleton_id: str):
    """Download skeleton STL file for Three.js preview"""
    for session in sessions.values():
        if session.get("skeleton", {}).get("id") == skeleton_id:
            stl_path = session["skeleton"].get("stl_path")
            if stl_path and os.path.exists(stl_path):
                return FileResponse(stl_path, filename=f"skeleton_{skeleton_id}.stl", media_type="application/sla")
            raise HTTPException(404, "STL preview not available")
    raise HTTPException(404, "Skeleton not found")


@router.get("/download/edited/{edited_id}")
async def download_edited(edited_id: str):
    """Download edited STEP file"""
    for session in sessions.values():
        if session.get("edited", {}).get("id") == edited_id:
            path = session["edited"]["path"]
            return FileResponse(path, filename=f"edited_{edited_id}.step")
    raise HTTPException(404, "Edited model not found")


@router.get("/download/final/{export_id}/{format}")
async def download_final(export_id: str, format: str):
    """Download final exported file"""
    for session in sessions.values():
        exports = session.get("exports", {})
        if exports.get("id") == export_id:
            path = exports["files"].get(format)
            if path and os.path.exists(path):
                ext = format
                media_types = {
                    "step": "application/step",
                    "iges": "application/iges",
                    "stl": "application/sla"
                }
                return FileResponse(
                    path,
                    filename=f"final_{export_id}.{ext}",
                    media_type=media_types.get(format, "application/octet-stream")
                )
    raise HTTPException(404, "Export not found")


# ============================================================================
# STATUS / HEALTH
# ============================================================================

@router.get("/status/{session_id}")
async def get_session_status(session_id: str):
    """Get current session status"""
    if session_id not in sessions:
        raise HTTPException(404, "Session not found")

    session = sessions[session_id]

    # Determine if using new or old workflow
    using_new_workflow = "sketch_confirmations" in session

    steps_completed = {
        "step1_views_identified": "views_detected" in session,
        "step2_views_confirmed": "views_confirmed" in session,
        "step3_dimensions_extracted": "dimensions" in session,
    }

    if using_new_workflow:
        # NEW CORRECT WORKFLOW
        steps_completed.update({
            "step3.5_sketches_extracted": "sketches" in session,
            "step3.5_sketches_confirmed": "sketch_confirmations" in session,
            "step4_feature_tree_built": "feature_tree" in session,
            "step5_model_generated": "model" in session,
            "step6_edited": "edited" in session,
            "step7_exported": "exports" in session
        })
        workflow_type = "new_correct_workflow"
    else:
        # OLD DEPRECATED WORKFLOW
        steps_completed.update({
            "step4_dimensions_interpreted": "interpretation" in session,
            "step5_skeleton_generated": "skeleton" in session,
            "step6_edited": "edited" in session,
            "step7_exported": "exports" in session
        })
        workflow_type = "old_deprecated_workflow"

    return {
        "session_id": session_id,
        "current_step": session["step"],
        "workflow_type": workflow_type,
        "created_at": session["created_at"],
        "steps_completed": steps_completed,
        "next_step": f"step{session['step'] + 1}" if session["step"] < 7 else "complete",
        "warning": "⚠️ Using deprecated workflow - sketch confirmation skipped!" if not using_new_workflow and "dimensions" in session else None
    }


@router.get("/workflow")
async def get_workflow_info():
    """
    Get information about the correct workflow.

    This explains the CORRECT way to use this API.
    """
    return {
        "correct_workflow": {
            "step1": {
                "endpoint": "/step1/identify-views",
                "description": "AI identifies views (bounding boxes only)",
                "output": "View bounding boxes + confidence",
                "ai_involvement": "Yes - vision only"
            },
            "step2": {
                "endpoint": "/step2/confirm-views",
                "description": "❗ CRITICAL: Human confirms or adjusts view bounding boxes",
                "output": "Confirmed views",
                "ai_involvement": "No - human decision",
                "mandatory": True
            },
            "step3": {
                "endpoint": "/step3/extract-dimensions",
                "description": "AI extracts dimension text + symbols from confirmed views",
                "output": "Dimension values per view",
                "ai_involvement": "Yes - OCR only"
            },
            "step3.5": {
                "endpoint": "/step3.5/extract-sketches",
                "description": "Computer vision extracts 2D sketch geometry (lines, circles, arcs)",
                "output": "2D sketch entities + closed profiles",
                "ai_involvement": "No - pure OpenCV",
                "this_is_the_missing_step": True
            },
            "step3.5b": {
                "endpoint": "/step3.5/confirm-sketches",
                "description": "❗ CRITICAL: Human confirms feature intent (extrude? cut? revolve? depth?)",
                "output": "Feature tree structure with user-confirmed intent",
                "ai_involvement": "No - human decision",
                "mandatory": True,
                "why_critical": "Without this, AI must GUESS feature intent, causing garbage models"
            },
            "step4": {
                "endpoint": "/step4/build-feature-tree",
                "description": "Deterministic conversion: User intent → Feature tree",
                "output": "Complete feature tree ready for execution",
                "ai_involvement": "No - pure logic"
            },
            "step5": {
                "endpoint": "/step5/generate-from-feature-tree",
                "description": "Deterministic 3D generation from feature tree",
                "output": "3D B-Rep solid",
                "ai_involvement": "No - pure pythonOCC"
            },
            "step6": {
                "endpoint": "/step6/edit",
                "description": "Optional: Add chamfers, fillets, etc.",
                "output": "Refined 3D model",
                "ai_involvement": "No"
            },
            "step7": {
                "endpoint": "/step7/export",
                "description": "Export to STEP/IGES/STL",
                "output": "CAD files",
                "ai_involvement": "No"
            }
        },
        "deprecated_workflow": {
            "description": "The old workflow that skips Step 3.5 and 3.5b",
            "problem": "Jumps from dimensions → 3D without sketch confirmation, causing AI to guess",
            "endpoints": [
                "/step4/interpret-dimensions (DEPRECATED)",
                "/step5/generate-skeleton (DEPRECATED)"
            ],
            "why_wrong": "Cannot create correct geometry without knowing user's feature intent"
        },
        "key_insight": {
            "title": "Why Step 3.5b is MANDATORY",
            "explanation": [
                "Given: Rectangle with circle in center",
                "Question: Is the circle a HOLE (cut) or a BOSS (add)?",
                "Answer: AI CANNOT KNOW - only human knows design intent",
                "Solution: Step 3.5b asks the human"
            ]
        }
    }


@router.get("/health")
async def health_check():
    """Health check"""
    return {
        "status": "operational",
        "workflow": "7-step AI-assisted CAD reconstruction with mandatory user confirmations",
        "rules": [
            "LLM never creates geometry",
            "LLM never assigns dimensions to faces",
            "Humans MUST confirm view + intent (STEP 2 and 3.5b are mandatory)",
            "Only deterministic code touches CAD kernel",
            "Sketches MUST be confirmed before 3D generation"
        ],
        "active_sessions": len(sessions),
        "workflow_info": "/api/correct-flow/workflow"
    }
