"""
HYBRID API - The NeoCad + pythonOCC Approach

This API implements the architecture from Fix_agents_and_3d_models.txt:

LAYER 1: Interpretation → Intent JSON
LAYER 2: Intent → OpenSCAD Code
LAYER 3: OpenSCAD → STL, Intent Replay → STEP

Key insight from NeoCad:
- AI generates OpenSCAD CODE directly (not dimensions/geometry)
- OpenSCAD execution is deterministic
- For STEP, we replay the intent in pythonOCC

Endpoints:
- /generate-from-drawing: Image → AI → OpenSCAD → STL
- /generate-from-intent: Intent JSON → OpenSCAD → STL
- /generate-from-text: Text description → AI → OpenSCAD → STL
- /export-step: Replay intent in pythonOCC → STEP
"""

from fastapi import APIRouter, File, UploadFile, HTTPException, Body, Query, Depends, Request
from fastapi.responses import FileResponse, Response
from typing import Dict, Any, List, Optional
import os
import tempfile
import uuid
from pathlib import Path
from datetime import datetime
import json
import traceback
import re
import functools
import anyio

from sqlalchemy.orm import Session
from app.core.database import get_db
from app.ai.multi_model_client import OpenRouterError
from app.core.security import get_current_user, get_optional_user, get_super_admin_user
from app.dependencies.credits import require_credit, require_credit_available, require_credit_chat_refine, deduct_credit_for_user
from app.models.user import User
from app.middleware.rate_limit import limiter, get_tier_limit

router = APIRouter(prefix="/api/hybrid", tags=["hybrid"])

# PERSISTENT STORAGE using PostgreSQL
# Replaces in-memory sessions dict - survives server restarts!
from app.db.session_store import get_session_store


def _safe_deduct_credit(db: Session, user: User, request, session_id: str, action: str = "generation"):
    """
    Deduct credit with DB connection recovery.
    After long LLM calls (5+ min), the DB connection may be stale.
    This refreshes it and retries. Never raises — credit deduction failure
    must not crash the response after a successful generation.
    """
    try:
        # Ping the connection; if stale, SQLAlchemy pool_pre_ping will reconnect
        try:
            db.execute(__import__('sqlalchemy').text("SELECT 1"))
        except Exception:
            db.rollback()  # Clear the broken transaction
            # The next query will get a fresh connection from the pool

        deduct_credit_for_user(db, user, request, session_id=session_id, action=action)
    except Exception as e:
        print(f"[hybrid] WARNING: Credit deduction failed (session saved): {e}")
        try:
            db.rollback()
        except Exception:
            pass
        # Log but don't crash — the model was already generated and saved
        try:
            from app.services.error_service import log_error
            log_error(
                error_type="credit_deduction_failed",
                message=f"Credit deduction failed after successful generation: {e}",
                source="hybrid_api._safe_deduct_credit",
                severity="warning",
                user_id=user.id,
                session_id=session_id,
                request=request,
            )
        except Exception:
            pass

def _safe_deduct_chat_refine(db: Session, user: User, request, session_id: str):
    """Post-success chat-refine deduction with the same never-raise/reconnect
    semantics as _safe_deduct_credit (uses the free-refinement allowance first)."""
    from app.dependencies.credits import deduct_credit_for_chat_refine
    try:
        try:
            db.execute(__import__('sqlalchemy').text("SELECT 1"))
        except Exception:
            db.rollback()
        deduct_credit_for_chat_refine(db, user, request, session_id=session_id)
    except Exception as e:
        print(f"[hybrid] WARNING: Chat-refine credit deduction failed (session saved): {e}")
        try:
            db.rollback()
        except Exception:
            pass
        try:
            from app.services.error_service import log_error
            log_error(
                error_type="credit_deduction_failed",
                message=f"Chat-refine credit deduction failed after success: {e}",
                source="hybrid_api._safe_deduct_chat_refine",
                severity="warning",
                user_id=user.id,
                session_id=session_id,
                request=request,
            )
        except Exception:
            pass


# Persistent file storage directory (mapped to Docker volume in production)
# Falls back to a temp directory for local development
_default_sessions_dir = "/data/sessions" if os.path.isdir("/data") else os.path.join(tempfile.gettempdir(), "forgecad_sessions")
SESSIONS_DIR = Path(os.environ.get("SESSIONS_DIR", _default_sessions_dir))


def _provider_http_error(err) -> HTTPException:
    """Map an upstream OpenRouter failure onto a status the client can act on.

    Deliberately never 402: that status drives the "you are out of credits"
    modal for the *user's* balance, and a provider-side billing or concurrency
    problem is not the customer's account. Transient upstream conditions become
    503 with Retry-After so the client can back off honestly.
    """
    headers = {"Retry-After": str(err.retry_after)} if err.retry_after else None
    if err.transient:
        return HTTPException(503, str(err), headers=headers)
    if err.status_code in (401, 402):
        # Misconfiguration or an empty provider wallet — the operator's problem.
        return HTTPException(503, str(err))
    return HTTPException(502, str(err))


def get_session_dir(session_id: str) -> Path:
    """Get (and create) the persistent directory for a session's files."""
    d = SESSIONS_DIR / session_id
    d.mkdir(parents=True, exist_ok=True)
    return d


# ============================================================================
# LAYER 1+2+3: FULL PIPELINE - Drawing → AI → OpenSCAD → STL
# ============================================================================

@router.post("/generate-from-drawing")
@limiter.limit(get_tier_limit)
async def generate_from_drawing(
    request: Request,
    file: UploadFile = File(..., description="Engineering drawing (PNG/JPG)"),
    model: Optional[str] = Query(None, description="AI model to use (e.g., claude-sonnet-4.6, gpt-5.5)"),
    current_user: User = Depends(require_credit_available),
    db: Session = Depends(get_db),
):
    """
    Generate 3D model from engineering drawing using NeoCad approach.

    This is the RECOMMENDED workflow for 2D-to-3D conversion.

    Pipeline:
        1. Image → AI generates OpenSCAD code
        2. OpenSCAD code → STL mesh
        3. Return STL for preview + code for editing

    Returns:
        {
            "session_id": "uuid",
            "scad_code": "// OpenSCAD code...",
            "parameters": [...],  // For UI sliders
            "stl_url": "/api/hybrid/download/{id}/stl",
            "success": true
        }
    """
    session_id = str(uuid.uuid4())

    try:
        # Save uploaded file
        temp_dir = get_session_dir(session_id)

        drawing_path = temp_dir / f"drawing{Path(file.filename).suffix}"
        with open(drawing_path, "wb") as f:
            content = await file.read()
            f.write(content)

        # Fail fast on unreadable PDFs (corrupt, password-protected, etc.)
        if drawing_path.suffix.lower() == ".pdf":
            from app.ai.multi_model_client import validate_pdf
            try:
                validate_pdf(str(drawing_path))
            except ValueError as pdf_err:
                raise HTTPException(400, str(pdf_err))

        # LAYER 1+2: AI generates OpenSCAD code from drawing using TOOL-BASED AGENT
        from app.ai.tool_based_agent import process_with_tools
        from app.ai.multi_model_client import get_default_model_for_task, get_available_models

        # Paywall gate: 402 if a non-paying user explicitly requested a paid model
        from app.dependencies.credits import assert_model_allowed
        allow_paid = assert_model_allowed(db, current_user, model)

        # Entitlement decides the default: subscribers get the strongest paid
        # vision model, free-tier users the best free one. This endpoint always
        # carries a drawing, so the default must be vision-capable either way.
        selected_model = model or get_default_model_for_task(
            needs_vision=True, allow_paid=allow_paid
        )

        # Validate model is available (has OpenRouter key)
        available_models = get_available_models()
        model_info = next((m for m in available_models if m["id"] == selected_model), None)
        if model_info and not model_info["available"]:
            raise HTTPException(
                400,
                f"Model '{selected_model}' is not available. "
                f"Please set the OPENROUTER_API_KEY environment variable. Get one at https://openrouter.ai/keys"
            )

        print(f"[hybrid] Using TOOL-BASED AGENT for initial generation with model: {selected_model}")

        # Extract sketch information from the drawing to help AI understand geometry
        sketch_info = None
        try:
            from app.ai.sketch_extractor import SketchExtractor, ExtractionConfig

            # Use balanced config for good line detection without too many false positives
            config = ExtractionConfig(
                # Contour filtering - balanced
                min_contour_area=150,          # Slightly relaxed
                min_contour_perimeter=50,      # Slightly relaxed
                contour_approx_epsilon=0.008,  # Good detail
                # Line filtering
                min_line_length=10.0,          # Reasonable minimum
                # Hough line detection
                hough_threshold=60,            # Moderate sensitivity
                hough_min_line_length=25,      # Minimum Hough line length
                hough_max_line_gap=10,         # Connect nearby segments
                # Circle detection - more strict to avoid false positives
                min_circle_radius=12,          # Reasonable minimum
                circle_param2=45,              # Higher = fewer false positives
                circle_min_dist=40,            # Don't detect overlapping circles
            )
            extractor = SketchExtractor(config=config)
            result_sketch = extractor.extract_from_view(str(drawing_path), "main")

            if result_sketch.success and result_sketch.sketches:
                sketch_info = {
                    "main": {
                        "sketches": [s.model_dump(mode='json') for s in result_sketch.sketches],
                        "analyses": [extractor.analyze_sketch(s).model_dump(mode='json') for s in result_sketch.sketches]
                    }
                }
                print(f"[hybrid] Extracted sketch info: {len(result_sketch.sketches)} sketch(es)")
        except Exception as e:
            print(f"[hybrid] Sketch extraction failed (non-fatal): {e}")
            # Continue without sketch info - AI will work from image alone

        try:
            result = await anyio.to_thread.run_sync(
                functools.partial(
                    process_with_tools,
                    user_message="Create an OpenSCAD model from this engineering drawing.",
                    current_code=None,
                    image_path=str(drawing_path),
                    error_message=None,
                    conversation_history=None,
                    model=selected_model,
                    sketch_info=sketch_info,
                    allow_paid=allow_paid,
                )
            )
        except OpenRouterError as e:
            raise _provider_http_error(e)
        except ValueError as e:
            # Handle API key errors gracefully
            if "API_KEY" in str(e):
                raise HTTPException(400, str(e))
            raise

        from app.services.model_stats_service import log_event, served_model_estimate
        log_event(
            "generate",
            user_id=str(current_user.id),
            session_id=session_id,
            task_type="image_to_3d",
            model_requested=selected_model,
            model_served=served_model_estimate(selected_model, has_image=True, allow_paid=allow_paid),
            success=bool(result.get("success")),
            detail=f"drawing: {file.filename}",
        )

        if not result["success"]:
            raise HTTPException(500, f"AI code generation failed: {result.get('message', 'Unknown error')}")

        scad_code = result["code"]
        parameters = result["parameters"]

        if not scad_code or not scad_code.strip():
            raise HTTPException(500, "AI returned empty code. Please try again with a more specific prompt.")

        print(f"[hybrid] Tool used: {result['tool_used']}")
        print(f"[hybrid] Generated code length: {len(scad_code)}")

        # NOTE: OpenSCAD execution happens in the FRONTEND via WASM (like NeoCad)
        # Backend only generates code - frontend compiles it to STL

        # Store session in database (PERSISTENT!)
        print(f"[generate-from-drawing] About to create session: {session_id}")
        store = get_session_store()
        print(f"[generate-from-drawing] Store: PostgreSQL")

        store.create_session(
            session_id=session_id,
            scad_code=scad_code,
            parameters=parameters,
            drawing_path=str(drawing_path),
            description="Generated from engineering drawing",
            user_id=str(current_user.id)
        )

        # Initialize chat history with actual code (matches NeoCad's artifact.code storage)
        chat_history = [
            {"role": "user", "content": "Create an OpenSCAD model from this engineering drawing."},
            {"role": "assistant", "content": scad_code}
        ]
        store.update_session(session_id, chat_history=chat_history)

        # Check if client is still connected before deducting credits
        if await request.is_disconnected():
            print(f"[generate-from-drawing] Client disconnected — session saved but credits NOT deducted. session_id={session_id}")
            return {"success": False, "message": "Client disconnected"}

        # Deduct credit AFTER successful generation
        _safe_deduct_credit(db, current_user, request, session_id=session_id, action="generation")

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": scad_code,
            "parameters": parameters,
            "message": "OpenSCAD code generated. Frontend will compile via WASM."
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(
                message=str(e), source="hybrid_api.generate_from_drawing",
                request=request, user_id=str(current_user.id), session_id=session_id,
            )
        except Exception:
            pass
        raise HTTPException(500, f"Generation failed: {str(e)}")


# ============================================================================
# LAYER 2+3: Intent JSON → OpenSCAD → STL
# ============================================================================

@router.post("/generate-from-intent")
@limiter.limit(get_tier_limit)
async def generate_from_intent(
    request: Request,
    intent: Dict[str, Any] = Body(..., description="CAD Intent JSON"),
    current_user: User = Depends(require_credit_available),
    db: Session = Depends(get_db),
):
    """
    Generate 3D model from structured CAD intent.

    This is the DETERMINISTIC path - no AI involved.
    Same intent always produces same geometry.

    Intent format:
        {
            "base_sketch": {"type": "rectangle", "width": 100, "height": 50},
            "operations": [
                {"op": "extrude", "depth": 20},
                {"op": "cut_hole", "diameter": 10, "position": {"x": 50, "y": 25}}
            ]
        }

    Returns:
        Same as generate-from-drawing
    """
    session_id = str(uuid.uuid4())

    try:
        # LAYER 2: Intent → OpenSCAD code
        from app.core.scad_program_builder import build_scad_from_intent
        from app.core.intent_model import intent_from_dict

        cad_intent = intent_from_dict(intent)
        scad_code = build_scad_from_intent(cad_intent)

        # Extract parameters from generated code
        from app.ai.scad_generator import SCADGenerator
        generator = SCADGenerator.__new__(SCADGenerator)
        parameters = generator._extract_parameters(scad_code)

        # NOTE: OpenSCAD execution happens in the FRONTEND via WASM
        # Backend only generates code

        # Store session in database (PERSISTENT!)
        store = get_session_store()
        store.create_session(
            session_id=session_id,
            scad_code=scad_code,
            parameters=parameters,
            intent=intent,
            description="Generated from intent",
            user_id=str(current_user.id)
        )

        # Deduct credit AFTER successful generation
        _safe_deduct_credit(db, current_user, request, session_id=session_id, action="generation")

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": scad_code,
            "parameters": parameters,
            "message": "OpenSCAD code generated from intent. Frontend will compile via WASM."
        }

    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(
                message=str(e), source="hybrid_api.generate_from_intent",
                request=request, user_id=str(current_user.id), session_id=session_id,
            )
        except Exception:
            pass
        raise HTTPException(500, f"Generation failed: {str(e)}")


# ============================================================================
# TEXT DESCRIPTION → OpenSCAD
# ============================================================================

@router.post("/generate-from-text")
@limiter.limit(get_tier_limit)
async def generate_from_text(
    request: Request,
    description: str = Body(..., embed=True, description="Text description of the part"),
    dimensions: Optional[Dict[str, Any]] = Body(None, description="Optional dimensions"),
    current_user: User = Depends(require_credit_available),
    db: Session = Depends(get_db),
):
    """
    Generate 3D model from text description.

    Like NeoCad's chat interface - describe what you want in natural language.

    Example:
        "A rectangular bracket with two mounting holes"

    Returns:
        Same as generate-from-drawing
    """
    session_id = str(uuid.uuid4())

    try:
        from app.ai.scad_generator import generate_scad_from_text
        from app.dependencies.credits import assert_model_allowed

        allow_paid = assert_model_allowed(db, current_user, None)

        result = await anyio.to_thread.run_sync(
            functools.partial(
                generate_scad_from_text, description, dimensions=dimensions,
                allow_paid=allow_paid,
            )
        )

        if not result["success"]:
            raise HTTPException(500, f"AI code generation failed: {result['error']}")

        scad_code = result["code"]
        parameters = result["parameters"]

        # NOTE: OpenSCAD execution happens in the FRONTEND via WASM
        # Backend only generates code

        # Store session in database (PERSISTENT!)
        store = get_session_store()
        store.create_session(
            session_id=session_id,
            scad_code=scad_code,
            parameters=parameters,
            description=f"Generated from text: {description[:100]}",
            user_id=str(current_user.id)
        )

        # Deduct credit AFTER successful generation
        _safe_deduct_credit(db, current_user, request, session_id=session_id, action="generation")

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": scad_code,
            "parameters": parameters,
            "message": "OpenSCAD code generated. Frontend will compile via WASM."
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(
                message=str(e), source="hybrid_api.generate_from_text",
                request=request, user_id=str(current_user.id), session_id=session_id,
            )
        except Exception:
            pass
        raise HTTPException(500, f"Generation failed: {str(e)}")


# ============================================================================
# DIRECT TEXT-TO-3D WITH INTEGRATED CHAT - New streamlined endpoint
# ============================================================================

@router.post("/create-from-prompt")
@limiter.limit(get_tier_limit)
async def create_from_prompt(
    request: Request,
    model: Optional[str] = Query(None, description="AI model to use"),
    current_user: User = Depends(require_credit_available),
    db: Session = Depends(get_db),
):
    """
    Create a 3D model directly from a text prompt, optionally with an image/PDF attachment.

    Accepts either:
    - JSON body: { "prompt": "..." }
    - FormData: prompt (field) + file (optional file upload)
    """
    session_id = str(uuid.uuid4())
    image_path = None

    try:
        content_type = request.headers.get("content-type", "")

        if "multipart/form-data" in content_type:
            form = await request.form()
            prompt = form.get("prompt", "")
            file = form.get("file")

            if file and hasattr(file, 'read'):
                # Save uploaded file to temp storage
                upload_dir = Path(tempfile.gettempdir()) / "forgecad_uploads"
                upload_dir.mkdir(exist_ok=True)
                file_ext = Path(file.filename).suffix if file.filename else ".png"
                image_path = str(upload_dir / f"{session_id}{file_ext}")
                content = await file.read()
                with open(image_path, "wb") as f:
                    f.write(content)
                print(f"[create-from-prompt] Saved uploaded file to: {image_path}")

                # Fail fast on unreadable PDFs (corrupt, password-protected, etc.)
                if file_ext.lower() == ".pdf":
                    from app.ai.multi_model_client import validate_pdf
                    try:
                        validate_pdf(image_path)
                    except ValueError as pdf_err:
                        raise HTTPException(400, str(pdf_err))
        else:
            body = await request.json()
            prompt = body.get("prompt", "")

        if not prompt:
            raise HTTPException(400, "Prompt is required")

        from app.ai.tool_based_agent import process_with_tools
        from app.ai.multi_model_client import get_default_model_for_task
        from app.dependencies.credits import assert_model_allowed

        allow_paid = assert_model_allowed(db, current_user, model)
        # Task picks vision vs text; entitlement picks free vs paid.
        selected_model = model or get_default_model_for_task(
            needs_vision=image_path is not None, allow_paid=allow_paid
        )

        print(f"[create-from-prompt] Prompt: {prompt[:100]}...")
        print(f"[create-from-prompt] Model: {selected_model}")
        print(f"[create-from-prompt] Has image: {image_path is not None}")

        # Build user message - keep it simple, trust the model (matches NeoCad approach)
        user_msg = prompt
        if image_path:
            user_msg = f"{prompt}" if prompt.strip() else "Create an OpenSCAD model from this engineering drawing."

        # Use tool-based agent for generation (NeoCad architecture)
        result = await anyio.to_thread.run_sync(
            functools.partial(
                process_with_tools,
                user_message=user_msg,
                current_code=None,
                image_path=image_path,
                error_message=None,
                conversation_history=None,
                model=selected_model,
                allow_paid=allow_paid,
            )
        )

        from app.services.model_stats_service import log_event, served_model_estimate
        log_event(
            "generate",
            user_id=str(current_user.id),
            session_id=session_id,
            task_type="image_to_3d" if image_path else "text_to_3d",
            model_requested=selected_model,
            model_served=served_model_estimate(selected_model, has_image=image_path is not None, allow_paid=allow_paid),
            success=bool(result.get("success")),
            detail=prompt,
        )

        if not result["success"]:
            print(f"[create-from-prompt] Generation failed: {result.get('message', 'Unknown error')}")
            raise HTTPException(500, f"Generation failed: {result.get('message', 'Unknown error')}")

        scad_code = result["code"]
        parameters = result["parameters"]

        if not scad_code or not scad_code.strip():
            print(f"[create-from-prompt] Empty code returned despite success flag")
            raise HTTPException(500, "AI returned empty code. Please try again with a more specific prompt.")

        print(f"[create-from-prompt] Generation succeeded ({len(scad_code)} chars)")

        # Store session (include drawing_path so refinements can reference the image)
        store = get_session_store()
        store.create_session(
            session_id=session_id,
            scad_code=scad_code,
            parameters=parameters,
            drawing_path=image_path if image_path else None,
            description=f"Created from prompt: {prompt[:100]}",
            user_id=str(current_user.id)
        )

        # Initialize chat history with the creation
        # Store actual CODE as assistant message (matches NeoCad - stores artifact.code)
        chat_history = [
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": scad_code}
        ]
        store.update_session(session_id, chat_history=chat_history)

        # Check if client is still connected before deducting credits
        # (nginx may have timed out the connection during the long AI call)
        if await request.is_disconnected():
            print(f"[create-from-prompt] Client disconnected — session saved but credits NOT deducted. session_id={session_id}")
            return {"success": False, "message": "Client disconnected"}

        # Deduct credit AFTER successful generation (not before)
        _safe_deduct_credit(db, current_user, request, session_id=session_id, action="generation")
        print(f"[create-from-prompt] Credit deducted, session_id={session_id}")

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": scad_code,
            "parameters": parameters,
            "message": result["message"],
            "chat_history": chat_history
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        try:
            from app.services.error_service import log_generation_error
            log_generation_error(
                message=str(e), source="hybrid_api.create_from_prompt",
                request=request, user_id=str(current_user.id), session_id=session_id,
            )
        except Exception:
            pass
        raise HTTPException(500, f"Creation failed: {str(e)}")


@router.post("/refine/{session_id}")
@limiter.limit(get_tier_limit)
async def refine_model(
    session_id: str,
    request: Request,
    current_user: User = Depends(require_credit_chat_refine),
    db: Session = Depends(get_db),
):
    """
    Refine an existing model via natural language.

    This is the chat interface for iterating on a model created via
    /create-from-prompt or /generate-from-drawing.

    Accepts JSON body: { "message": "Make the holes larger" }

    Returns same structure as /create-from-prompt
    """
    body = await request.json()
    message = body.get("message", "")
    model = body.get("model")  # Optional: use same model as creation
    target_region = body.get("target_region")  # Optional: selected region for targeted refinement
    if not message:
        raise HTTPException(400, "Message is required")
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Verify ownership
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    current_code = session["scad_code"]
    chat_history = session.get("chat_history", [])
    drawing_path = session.get("drawing_path")

    try:
        from app.ai.tool_based_agent import process_with_tools
        from app.ai.multi_model_client import get_default_model
        from app.dependencies.credits import assert_model_allowed

        selected_model = model or get_default_model()
        allow_paid = assert_model_allowed(db, current_user, model)

        # Build enhanced message with targeted region context
        enhanced_message = message
        if target_region and isinstance(target_region, dict):
            try:
                region_desc = str(target_region.get("description", ""))[:500]  # Cap description length
                dims = target_region.get("dimensions", {})
                centroid = target_region.get("centroid", {})
                area = float(target_region.get("surfaceArea", 0))

                # Safely extract numeric values with fallbacks
                dx = float(dims.get("x", 0)) if isinstance(dims, dict) else 0
                dy = float(dims.get("y", 0)) if isinstance(dims, dict) else 0
                dz = float(dims.get("z", 0)) if isinstance(dims, dict) else 0
                cx = float(centroid.get("x", 0)) if isinstance(centroid, dict) else 0
                cy = float(centroid.get("y", 0)) if isinstance(centroid, dict) else 0
                cz = float(centroid.get("z", 0)) if isinstance(centroid, dict) else 0

                region_context = (
                    f"\n\nTARGETED REFINEMENT — The user has selected a specific region of the model:\n"
                    f"  Region: {region_desc}\n"
                    f"  Dimensions: {dx:.1f} x {dy:.1f} x {dz:.1f} mm\n"
                    f"  Center position: ({cx:.1f}, {cy:.1f}, {cz:.1f})\n"
                    f"  Surface area: {area:.1f} mm2\n\n"
                    f"IMPORTANT: Only modify the code that generates geometry in this region. "
                    f"Keep ALL other parts of the model unchanged. "
                    f"This is a targeted fix — do not regenerate the entire model. "
                    f"Look at the OpenSCAD code and identify which module, shape, or boolean operation "
                    f"creates geometry at this position and size, then modify only that section."
                )
                enhanced_message = message + region_context
                print(f"[refine] Targeted refinement — region: {region_desc}")
            except (ValueError, TypeError, AttributeError) as e:
                print(f"[refine] Invalid target_region data, ignoring: {e}")

        # Add user message to history
        chat_history.append({"role": "user", "content": message})

        # Check if original drawing still exists
        drawing_exists = drawing_path and os.path.exists(drawing_path)

        # Process with tool-based agent (pass original drawing for context)
        result = await anyio.to_thread.run_sync(
            functools.partial(
                process_with_tools,
                user_message=enhanced_message,
                current_code=current_code,
                image_path=drawing_path if drawing_exists else None,
                error_message=None,
                conversation_history=chat_history[:-1],
                model=selected_model,
                allow_paid=allow_paid,
            )
        )

        from app.services.model_stats_service import log_event, served_model_estimate
        log_event(
            "refine",
            user_id=str(current_user.id),
            session_id=session_id,
            model_requested=selected_model,
            model_served=served_model_estimate(selected_model, has_image=bool(drawing_exists), allow_paid=allow_paid),
            success=bool(result.get("success")),
            detail=message,
        )

        if not result["success"]:
            chat_history.append({
                "role": "assistant",
                "content": f"Error: {result.get('message', 'Unknown error')}"
            })
            raise HTTPException(500, f"Refinement failed: {result.get('message')}")

        new_code = result["code"]
        parameters = result["parameters"]

        # Add AI response to history - include the ACTUAL CODE (matches NeoCad behavior)
        # NeoCad stores artifact.code as the assistant message so the model can see
        # what was generated in previous turns during refinement
        chat_history.append({"role": "assistant", "content": new_code})

        # Save old code for undo
        store.add_to_history(session_id, current_code)

        # Update session
        store.update_session(
            session_id=session_id,
            scad_code=new_code,
            parameters=parameters,
            chat_history=chat_history
        )

        history = store.get_history(session_id, limit=1)

        # Deduct AFTER success (free-refinement allowance first)
        _safe_deduct_chat_refine(db, current_user, request, session_id=session_id)

        return {
            "success": True,
            "session_id": session_id,
            "scad_code": new_code,
            "parameters": parameters,
            "message": result["message"],
            "chat_history": chat_history,
            "can_undo": len(history) > 0,
            "tool_used": result["tool_used"]
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Refinement failed: {str(e)}")


# ============================================================================
# CHAT REFINEMENT - NeoCad-style iterative improvement
# ============================================================================

@router.post("/sessions/{session_id}/accept")
async def accept_session_model(
    session_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """Record that the user accepted the AI-generated model (quality signal).

    Fire-and-forget analytics from the workspace Accept button — feeds the
    per-model acceptance rate behind the "best for" picker badges.
    """
    store = get_session_store()
    session = store.get_session(session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    model = None
    try:
        body = await request.json()
        model = body.get("model")
    except Exception:
        pass

    from app.services.model_stats_service import log_event
    log_event(
        "accept",
        user_id=str(current_user.id),
        session_id=session_id,
        model_requested=model,
        model_served=model,
    )
    return {"success": True}


@router.post("/chat/{session_id}")
@limiter.limit(get_tier_limit)
async def chat_refine(
    request: Request,
    session_id: str,
    message: str = Body(..., embed=True, description="User message"),
    error_message: Optional[str] = Body(None, description="OpenSCAD error to fix"),
    image_data: Optional[str] = Body(None, description="Base64 encoded image to attach"),
    reference_crop_ids: Optional[List[str]] = Body(None, description="List of crop IDs to reference"),
    target_region: Optional[Dict] = Body(None, description="Selected region for targeted refinement"),
    current_user: User = Depends(require_credit_chat_refine),
    db: Session = Depends(get_db),
):
    """
    Chat-based model refinement - NeoCad's killer feature with TOOL-BASED ARCHITECTURE.

    Send messages to iteratively refine the model:
        "Make the holes larger"
        "Add fillets to the corners"
        "The height should be 30mm not 20mm"
        "Add two more mounting holes on the left side"

    NOW USES TOOL-BASED AGENT:
    - Outer agent decides whether to regenerate code or just update parameters
    - Inner agent generates expert OpenSCAD code
    - Much smarter and more reliable than direct prompting

    Returns:
        {
            "success": true,
            "message": "AI response message",
            "scad_code": "updated code",
            "parameters": [...],
            "chat_history": [...],
            "tool_used": "build_parametric_model" | "apply_parameter_changes" | "none"
        }
    """
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Verify ownership
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    current_code = session["scad_code"]
    drawing_path = session.get("drawing_path")  # CRITICAL: Get original drawing for refinement
    intent = session.get("intent", {})  # Extracted dimensions, sketches, etc.

    # Get chat history
    chat_history = session.get("chat_history", [])

    # Build dimension context if available (from detailed workflow)
    dimension_context = ""
    if intent and isinstance(intent, dict):
        dims = intent.get("dimensions", {})
        if dims:
            dimension_context = "\n\nREFERENCE DIMENSIONS FROM DRAWING:\n"
            for view_id, view_dims in dims.items():
                if isinstance(view_dims, dict) and "dimensions" in view_dims:
                    dimension_context += f"  {view_id}:\n"
                    for dim in view_dims["dimensions"][:10]:  # Limit to 10 per view
                        dimension_context += f"    - {dim.get('type', 'unknown')}: {dim.get('value', 'N/A')} {dim.get('unit', 'mm')}\n"

    try:
        from app.ai.tool_based_agent import process_with_tools
        import os
        import base64

        # Add user message to history
        chat_history.append({"role": "user", "content": message})

        # Determine which image(s) to use
        image_path_to_use = drawing_path
        additional_image_paths = []

        # Handle reference crops - collect paths for referenced crops
        if reference_crop_ids:
            reference_crops = session.get("reference_crops", [])
            for crop_id in reference_crop_ids:
                crop = next((c for c in reference_crops if c["id"] == crop_id), None)
                if crop and crop.get("path") and os.path.exists(crop["path"]):
                    additional_image_paths.append(crop["path"])
                    print(f"[chat_refine] Including reference crop: {crop.get('name')} ({crop_id})")

        # If user attached an image, save it and use it instead
        if image_data:
            try:
                temp_dir = get_session_dir(session_id)
                user_image_path = temp_dir / f"user_image_{uuid.uuid4()}.png"

                # Handle data URL format (data:image/png;base64,...)
                if "," in image_data:
                    image_data_clean = image_data.split(",", 1)[1]
                else:
                    image_data_clean = image_data

                with open(user_image_path, "wb") as f:
                    f.write(base64.b64decode(image_data_clean))

                image_path_to_use = str(user_image_path)
                print(f"[chat_refine] User attached image saved to: {image_path_to_use}")
            except Exception as e:
                print(f"[chat_refine] Failed to save user image: {e}")
                # Fall back to original drawing

        # If reference crops provided but no user image, use first crop as primary
        if additional_image_paths and not image_data:
            image_path_to_use = additional_image_paths[0]
            additional_image_paths = additional_image_paths[1:]

        print(f"[chat_refine] Session ID: {session_id}")
        print(f"[chat_refine] Message: {message}")
        print(f"[chat_refine] Primary image path: {image_path_to_use}")
        print(f"[chat_refine] Additional images: {len(additional_image_paths)}")
        print(f"[chat_refine] Image exists: {os.path.exists(image_path_to_use) if image_path_to_use else False}")
        print(f"[chat_refine] Current code length: {len(current_code)}")
        print(f"[chat_refine] Has dimension context: {len(dimension_context) > 0}")
        print(f"[chat_refine] Using TOOL-BASED AGENT architecture")

        # Build enhanced message with dimension context
        enhanced_message = message
        if dimension_context:
            enhanced_message = f"{message}{dimension_context}\n\nUSE THESE DIMENSIONS as reference when making changes!"

        # Add targeted region context if user selected a specific part
        if target_region and isinstance(target_region, dict):
            try:
                region_desc = str(target_region.get("description", ""))[:500]
                dims = target_region.get("dimensions", {})
                centroid = target_region.get("centroid", {})
                area = float(target_region.get("surfaceArea", 0))
                dx = float(dims.get("x", 0)) if isinstance(dims, dict) else 0
                dy = float(dims.get("y", 0)) if isinstance(dims, dict) else 0
                dz = float(dims.get("z", 0)) if isinstance(dims, dict) else 0
                cx = float(centroid.get("x", 0)) if isinstance(centroid, dict) else 0
                cy = float(centroid.get("y", 0)) if isinstance(centroid, dict) else 0
                cz = float(centroid.get("z", 0)) if isinstance(centroid, dict) else 0

                enhanced_message += (
                    f"\n\nTARGETED REFINEMENT — The user has selected a specific region of the model:\n"
                    f"  Region: {region_desc}\n"
                    f"  Dimensions: {dx:.1f} x {dy:.1f} x {dz:.1f} mm\n"
                    f"  Center position: ({cx:.1f}, {cy:.1f}, {cz:.1f})\n"
                    f"  Surface area: {area:.1f} mm2\n\n"
                    f"IMPORTANT: Only modify the code that generates geometry in this region. "
                    f"Keep ALL other parts of the model unchanged. "
                    f"This is a targeted fix — do not regenerate the entire model."
                )
                print(f"[chat_refine] Targeted refinement — region: {region_desc}")
            except (ValueError, TypeError, AttributeError) as e:
                print(f"[chat_refine] Invalid target_region data, ignoring: {e}")

        # Add note about reference images if any
        if additional_image_paths or reference_crop_ids:
            enhanced_message += "\n\nNote: Reference image(s) from the original drawing are attached for context."

        # Paywall gate: chat uses the default model; restrict to free chain for
        # non-paying users
        from app.dependencies.credits import assert_model_allowed
        allow_paid = assert_model_allowed(db, current_user, None)

        # Process with tool-based agent (NeoCad style!)
        # NeoCad sends FULL conversation history - no truncation
        result = await anyio.to_thread.run_sync(
            functools.partial(
                process_with_tools,
                user_message=enhanced_message,
                current_code=current_code,
                image_path=image_path_to_use,
                error_message=error_message,
                conversation_history=chat_history[:-1],
                additional_images=additional_image_paths if additional_image_paths else None,
                allow_paid=allow_paid,
            )
        )

        if not result["success"]:
            # Add error to chat history
            chat_history.append({
                "role": "assistant",
                "content": f"I encountered an error: {result.get('message', 'Unknown error')}"
            })
            session["chat_history"] = chat_history
            raise HTTPException(500, f"Refinement failed: {result.get('message', 'Unknown error')}")

        new_code = result["code"]
        parameters = result["parameters"]
        ai_message = result["message"]
        tool_used = result["tool_used"]

        print(f"[chat_refine] Tool used: {tool_used}")
        print(f"[chat_refine] AI message: {ai_message}")
        print(f"[chat_refine] New code length: {len(new_code)}")

        # Add AI response to history - store ACTUAL CODE (matches NeoCad's artifact.code behavior)
        chat_history.append({"role": "assistant", "content": new_code})

        # Save old code to history for undo
        store.add_to_history(session_id, current_code)

        # Update session in database
        store.update_session(
            session_id=session_id,
            scad_code=new_code,
            parameters=parameters,
            chat_history=chat_history
        )

        history = store.get_history(session_id, limit=1)

        # Deduct AFTER success (free-refinement allowance first)
        _safe_deduct_chat_refine(db, current_user, request, session_id=session_id)

        return {
            "success": True,
            "message": ai_message,
            "scad_code": new_code,
            "parameters": parameters,
            "chat_history": chat_history,
            "can_undo": len(history) > 0,
            "tool_used": tool_used  # Return which tool was used
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Chat failed: {str(e)}")


@router.post("/undo/{session_id}")
async def undo_change(session_id: str, current_user: User = Depends(get_current_user)):
    """Undo last code change."""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    # Pop from history table
    previous_code = store.pop_history(session_id)

    if not previous_code:
        raise HTTPException(400, "Nothing to undo")

    # Re-extract parameters
    from app.ai.scad_generator import SCADGenerator
    generator = SCADGenerator.__new__(SCADGenerator)
    parameters = generator._extract_parameters(previous_code)

    # Update session in database
    store.update_session(
        session_id=session_id,
        scad_code=previous_code,
        parameters=parameters
    )

    # Check if more history exists
    remaining_history = store.get_history(session_id, limit=1)

    print(f"[undo] Restored previous code, length: {len(previous_code)}")
    print(f"[undo] Remaining history entries: {len(remaining_history)}")

    return {
        "success": True,
        "scad_code": previous_code,
        "parameters": parameters,
        "can_undo": len(remaining_history) > 0
    }


@router.post("/apply-parameters/{session_id}")
async def apply_parameters(
    session_id: str,
    parameters: Dict[str, Any] = Body(..., description="Parameter name-value pairs"),
    current_user: User = Depends(get_current_user)
):
    """
    Apply parameter changes without AI - just update values in code.

    Used when user adjusts sliders in the UI.
    """
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    current_code = session["scad_code"]

    print(f"[apply-parameters] Received: {parameters}")
    print(f"[apply-parameters] Current code length: {len(current_code)}")

    try:
        # Update parameter values in code
        new_code = current_code

        # Initialize generator for parameter extraction
        from app.ai.scad_generator import SCADGenerator
        generator = SCADGenerator.__new__(SCADGenerator)

        # Patch parameters deterministically - Direct port from NeoCad
        current_params = generator._extract_parameters(new_code)
        print(f"[apply-parameters] Extracted {len(current_params)} parameters from code")

        updates_applied = 0
        for name, value in parameters.items():
            # Find target parameter specs
            target = next((p for p in current_params if p["name"] == name), None)
            if not target:
                print(f"[apply-parameters] WARNING: Parameter '{name}' not found in code!")
                continue

            print(f"[apply-parameters] Updating '{name}' from {target['value']} to {value} (type: {target['type']})")

            # Coerce value based on existing type
            coerced_val = value
            try:
                if target["type"] == "number":
                    coerced_val = float(value)
                elif target["type"] == "text" or target["type"] == "string":
                    coerced_val = str(value)
                elif target["type"] == "boolean":
                    if isinstance(value, str):
                        coerced_val = value.lower() == "true"
                    else:
                        coerced_val = bool(value)
            except Exception as e:
                print(f"[apply-parameters] WARNING: Failed to coerce value for '{name}': {e}")
                pass

            # Regex replacement
            # TS: `^\\s*(${escapeRegExp(target.name)}\\s*=\\s*)[^;]+;([\\t\\f\\cK ]*\\/\\/[^\\n]*)?`
            pattern = rf"^(\s*{re.escape(name)}\s*=\s*)([^;]+);([ \t\f\v]*//[^\n]*)?"

            # Check if pattern matches before replacement
            match_test = re.search(pattern, new_code, flags=re.MULTILINE)
            if not match_test:
                print(f"[apply-parameters] ERROR: Pattern did not match for parameter '{name}'!")
                print(f"[apply-parameters] Pattern: {pattern}")
                print(f"[apply-parameters] Searching in code: {new_code[:500]}")
                continue

            old_value = match_test.group(2).strip()
            print(f"[apply-parameters] Found parameter line: {match_test.group(0).strip()}")

            def replacer(match):
                g1 = match.group(1) # prefix
                g3 = match.group(3) or "" # comment suffix

                # Format value string
                if target["type"] == "string":
                     val_str = f'"{str(coerced_val)}"'
                elif target["type"] == "boolean":
                    val_str = "true" if coerced_val else "false"
                else:
                    # Number or others
                    val_str = str(coerced_val)
                    if val_str.endswith(".0"): val_str = val_str[:-2]

                return f"{g1}{val_str};{g3}"

            code_before = new_code
            new_code = re.sub(pattern, replacer, new_code, count=1, flags=re.MULTILINE)

            if code_before != new_code:
                updates_applied += 1
                print(f"[apply-parameters] ✓ Successfully updated '{name}' from '{old_value}' to '{coerced_val}'")
            else:
                print(f"[apply-parameters] WARNING: Code unchanged after replacement for '{name}'!")

        print(f"[apply-parameters] Applied {updates_applied}/{len(parameters)} parameter updates")

        # Re-extract parameters with new values
        new_parameters = generator._extract_parameters(new_code)

        # Update session in database
        store.update_session(
            session_id=session_id,
            scad_code=new_code,
            parameters=new_parameters
        )

        print(f"[apply-parameters] Success - new code length: {len(new_code)}")
        print(f"[apply-parameters] Session updated in database")

        return {
            "success": True,
            "scad_code": new_code,
            "parameters": new_parameters
        }

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Parameter update failed: {str(e)}")


# ============================================================================
# EXECUTE SCAD CODE DIRECTLY
# ============================================================================

@router.post("/execute")
async def execute_scad_code(
    code: str = Body(..., embed=True, description="OpenSCAD code"),
    parameters: Optional[Dict[str, Any]] = Body(None, description="Parameter overrides"),
    current_user: User = Depends(get_current_user)
):
    """
    Execute OpenSCAD code directly.

    Useful when:
    - User edits code manually in the frontend
    - Applying parameter changes from sliders
    - Testing code modifications
    """
    session_id = str(uuid.uuid4())

    try:
        from app.core.scad_executor import execute_scad, check_openscad_available

        available, msg = check_openscad_available()
        if not available:
            raise HTTPException(
                503,
                f"OpenSCAD not available on server. {msg}. "
                "Use frontend WASM execution instead."
            )

        stl_path = execute_scad(code, output_format="stl", parameters=parameters)

        # Store in database
        store = get_session_store()
        from app.ai.scad_generator import SCADGenerator
        generator = SCADGenerator.__new__(SCADGenerator)
        params = generator._extract_parameters(code)

        store.create_session(
            session_id=session_id,
            scad_code=code,
            parameters=params,
            stl_path=stl_path,
            description="Direct execution",
            user_id=str(current_user.id)
        )

        return {
            "success": True,
            "session_id": session_id,
            "stl_url": f"/api/hybrid/download/{session_id}/stl"
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"Execution failed: {str(e)}")


# ============================================================================
# STEP EXPORT VIA INTENT REPLAY
# ============================================================================

@router.post("/export-step/{session_id}")
async def export_step(session_id: str, current_user: User = Depends(get_current_user)):
    """
    Export model to STEP format.

    This uses the intent replay approach:
    1. Parse OpenSCAD code to extract operations
    2. Replay those operations using pythonOCC
    3. Export as STEP

    Note: This is best-effort - complex OpenSCAD features
    may not translate perfectly to B-Rep.
    """
    store = get_session_store()
    session = store.get_session(session_id)

    print(f"[export-step] Requested for session: {session_id}")
    print(f"[export-step] Session found: {session is not None}")

    if not session:
        raise HTTPException(
            404,
            f"Session not found. The session may have expired. Please regenerate the model."
        )

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    try:
        # Check if we already have a STEP file
        if session.get("step_path") and os.path.exists(session["step_path"]):
            return {
                "success": True,
                "step_url": f"/api/hybrid/download/{session_id}/step"
            }

        # Check if we have an intent we can replay
        if session.get("intent"):
            from app.core.cadquery_replay import replay_intent_to_step
            step_path = await anyio.to_thread.run_sync(
                functools.partial(replay_intent_to_step, session["intent"])
            )
        else:
            # Try to convert from SCAD code
            from app.core.cadquery_replay import convert_scad_to_step
            step_path = await anyio.to_thread.run_sync(
                functools.partial(convert_scad_to_step, session["scad_code"])
            )

        # Update session with STEP path
        store.update_session(session_id=session_id, step_path=step_path)

        return {
            "success": True,
            "step_url": f"/api/hybrid/download/{session_id}/step"
        }

    except ImportError as e:
        raise HTTPException(
            501,
            f"STEP export requires pythonOCC. Install with: conda install -c conda-forge pythonocc-core. Error: {str(e)}"
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"STEP export failed: {str(e)}")


@router.post("/export-step-direct")
async def export_step_direct(
    scad_code: str = Body(..., embed=True, description="OpenSCAD code to convert"),
    current_user: User = Depends(get_current_user)
):
    """
    Export STEP directly from OpenSCAD code (no session required).

    Use this if session was lost due to server restart.
    """
    try:
        from app.core.cadquery_replay import convert_scad_to_step
        step_path = await anyio.to_thread.run_sync(
            functools.partial(convert_scad_to_step, scad_code)
        )

        # Create a session in database for download
        session_id = str(uuid.uuid4())
        store = get_session_store()

        from app.ai.scad_generator import SCADGenerator
        generator = SCADGenerator.__new__(SCADGenerator)
        params = generator._extract_parameters(scad_code)

        store.create_session(
            session_id=session_id,
            scad_code=scad_code,
            parameters=params,
            step_path=step_path,
            description="Direct STEP export",
            user_id=str(current_user.id)
        )

        return {
            "success": True,
            "session_id": session_id,
            "step_url": f"/api/hybrid/download/{session_id}/step"
        }

    except ImportError as e:
        raise HTTPException(
            501,
            f"STEP export requires pythonOCC. Install with: conda install -c conda-forge pythonocc-core"
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"STEP export failed: {str(e)}")


@router.post("/export-step-from-stl/{session_id}")
async def export_step_from_stl(
    session_id: str,
    stl_file: UploadFile = File(..., description="STL file compiled by frontend WASM"),
    current_user: User = Depends(get_current_user)
):
    """
    Export STEP from an STL mesh file uploaded by the frontend.

    This is the most reliable STEP export method because:
    - The STL is already correctly compiled by OpenSCAD WASM in the browser
    - pythonOCC sews the mesh into a solid and exports exact-dimension STEP
    - No fragile regex parsing of OpenSCAD code needed
    """
    store = get_session_store()
    session = store.get_session(session_id)

    # Allow export even without session — create one if needed
    if session and session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    try:
        # Check if we already have a STEP file for this session
        if session and session.get("step_path") and os.path.exists(session["step_path"]):
            return {
                "success": True,
                "step_url": f"/api/hybrid/download/{session_id}/step"
            }

        # Save uploaded STL to temp file
        stl_dir = Path(tempfile.gettempdir()) / "forgecad_stl_uploads"
        stl_dir.mkdir(exist_ok=True)
        stl_path = stl_dir / f"{session_id}.stl"

        content = await stl_file.read()
        if len(content) < 84:  # Minimum valid STL: 80-byte header + 4-byte triangle count
            raise HTTPException(400, "Invalid STL file: too small")

        with open(stl_path, "wb") as f:
            f.write(content)

        print(f"[export-step-from-stl] Received STL ({len(content)} bytes) for session {session_id}")

        # Convert STL → STEP (uses pythonOCC if available, otherwise pure-Python)
        from app.core.cadquery_replay import convert_stl_to_step
        step_path = await anyio.to_thread.run_sync(
            functools.partial(convert_stl_to_step, str(stl_path), part_name=f"model_{session_id[:8]}")
        )

        # Update session with STEP path
        if session:
            store.update_session(session_id=session_id, step_path=step_path)
        else:
            # Create minimal session for download
            store.create_session(
                session_id=session_id,
                scad_code="",
                parameters=[],
                step_path=step_path,
                description="STL-to-STEP export",
                user_id=str(current_user.id)
            )

        # Cleanup temp STL
        try:
            stl_path.unlink()
        except:
            pass

        return {
            "success": True,
            "step_url": f"/api/hybrid/download/{session_id}/step"
        }

    except HTTPException:
        raise
    except OpenRouterError as e:
        raise _provider_http_error(e)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"STEP export failed: {str(e)}")


async def _save_uploaded_stl(stl_file: UploadFile, session_id: str) -> str:
    """Persist an uploaded STL mesh to a temp file and return its path."""
    content = await stl_file.read()
    if len(content) < 84:  # 80-byte header + 4-byte triangle count
        raise HTTPException(400, "Invalid STL file: too small")
    stl_dir = Path(tempfile.gettempdir()) / "forgecad_stl_uploads"
    stl_dir.mkdir(exist_ok=True)
    stl_path = stl_dir / f"{session_id}.stl"
    with open(stl_path, "wb") as f:
        f.write(content)
    return str(stl_path)


@router.post("/export-3mf-from-stl/{session_id}")
async def export_3mf_from_stl(
    session_id: str,
    stl_file: UploadFile = File(..., description="STL compiled by frontend WASM"),
    current_user: User = Depends(get_current_user),
):
    """Convert a frontend-compiled STL mesh to 3MF and stream it back for download."""
    stl_path = await _save_uploaded_stl(stl_file, session_id)
    try:
        from app.exporters.mesh_exporter import convert_stl_to_3mf
        out_path = await anyio.to_thread.run_sync(
            functools.partial(convert_stl_to_3mf, stl_path, part_name=f"model_{session_id[:8]}")
        )
        return FileResponse(
            out_path,
            filename=f"model_{session_id}.3mf",
            media_type="model/3mf",
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"3MF export failed: {str(e)}")
    finally:
        try:
            os.unlink(stl_path)
        except OSError:
            pass


@router.post("/export-dxf-from-stl/{session_id}")
async def export_dxf_from_stl(
    session_id: str,
    stl_file: UploadFile = File(..., description="STL compiled by frontend WASM"),
    current_user: User = Depends(get_current_user),
):
    """Project a frontend-compiled STL to a 2D top-view outline and return it as DXF."""
    stl_path = await _save_uploaded_stl(stl_file, session_id)
    try:
        from app.exporters.mesh_exporter import convert_stl_to_dxf
        out_path = await anyio.to_thread.run_sync(
            functools.partial(convert_stl_to_dxf, stl_path, part_name=f"model_{session_id[:8]}")
        )
        return FileResponse(
            out_path,
            filename=f"model_{session_id}.dxf",
            media_type="application/dxf",
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"DXF export failed: {str(e)}")
    finally:
        try:
            os.unlink(stl_path)
        except OSError:
            pass


@router.post("/export-gcode-from-stl/{session_id}")
async def export_gcode_from_stl(
    session_id: str,
    stl_file: UploadFile = File(..., description="STL compiled by frontend WASM"),
    current_user: User = Depends(get_current_user),
):
    """Slice a frontend-compiled STL into printer-ready G-code (generic FDM profile)."""
    from app.exporters.gcode_exporter import slicer_available, convert_stl_to_gcode
    if not slicer_available():
        raise HTTPException(
            501,
            "G-code slicing is not available on this server (no slicer installed).",
        )
    stl_path = await _save_uploaded_stl(stl_file, session_id)
    try:
        out_path = await anyio.to_thread.run_sync(
            functools.partial(convert_stl_to_gcode, stl_path, part_name=f"model_{session_id[:8]}")
        )
        return FileResponse(
            out_path,
            filename=f"model_{session_id}.gcode",
            media_type="text/x.gcode",
        )
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(500, f"G-code export failed: {str(e)}")
    finally:
        try:
            os.unlink(stl_path)
        except OSError:
            pass


@router.get("/export-capabilities")
async def export_capabilities(response: Response):
    """Report which optional export formats are available on this server."""
    try:
        from app.exporters.gcode_exporter import slicer_available
        gcode = slicer_available()
    except Exception:
        gcode = False
    response.headers["Cache-Control"] = "public, max-age=300"
    return {
        "stl": True,
        "step": True,
        "scad": True,
        "3mf": True,
        "dxf": True,
        "gcode": gcode,
        "drawing": True,
    }


# ============================================================================
# DOWNLOAD ENDPOINTS
# ============================================================================

@router.get("/download/{session_id}/stl")
async def download_stl(session_id: str, current_user: User = Depends(get_current_user)):
    """Download STL file"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    stl_path = session.get("stl_path")
    if not stl_path or not os.path.exists(stl_path):
        raise HTTPException(404, "STL file not available. Frontend generates STL via WASM.")

    return FileResponse(
        stl_path,
        filename=f"model_{session_id}.stl",
        media_type="application/sla"
    )


@router.get("/download/{session_id}/step")
async def download_step(session_id: str, current_user: User = Depends(get_current_user)):
    """Download STEP file"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    step_path = session.get("step_path")
    if not step_path or not os.path.exists(step_path):
        raise HTTPException(404, "STEP file not available. Generate it first with /export-step")

    return FileResponse(
        step_path,
        filename=f"model_{session_id}.step",
        media_type="application/step"
    )


@router.get("/download/{session_id}/scad")
async def download_scad(session_id: str, current_user: User = Depends(get_current_user)):
    """Download OpenSCAD source code"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    scad_code = session.get("scad_code")
    if not scad_code:
        raise HTTPException(404, "SCAD code not available")

    return Response(
        content=scad_code,
        media_type="text/plain",
        headers={"Content-Disposition": f"attachment; filename=model_{session_id}.scad"}
    )


# ============================================================================
# SESSION MANAGEMENT
# ============================================================================

@router.get("/session/{session_id}")
async def get_session_details(session_id: str, current_user: User = Depends(get_current_user)):
    """Get session details - used for recovering session on page refresh"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Verify ownership (allow access to legacy sessions without user_id)
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    return {
        "session_id": session_id,
        "scad_code": session.get("scad_code"),
        "parameters": session.get("parameters", []),
        "chat_history": session.get("chat_history", []),
        "drawing_path": session.get("drawing_path"),
        "has_drawing": bool(session.get("drawing_path") and os.path.exists(session.get("drawing_path", ""))),
        "description": session.get("description"),
        "reference_crops": session.get("reference_crops", []),
        "has_stl": session.get("stl_path") is not None and os.path.exists(session.get("stl_path", "")),
        "has_step": session.get("step_path") is not None and os.path.exists(session.get("step_path", "")),
        "created_at": session.get("created_at"),
        "updated_at": session.get("updated_at")
    }


@router.get("/sessions/recent")
async def get_recent_sessions(limit: int = 10, current_user: User = Depends(get_current_user)):
    """Get list of recent sessions for the current user"""
    store = get_session_store()
    sessions = store.list_sessions(limit=limit, user_id=str(current_user.id))

    return {
        "success": True,
        "sessions": sessions
    }


@router.patch("/session/{session_id}")
async def update_session_metadata(
    session_id: str,
    body: dict = Body(...),
    current_user: User = Depends(get_current_user),
):
    """Update session metadata (e.g. description/title)"""
    store = get_session_store()
    session = store.get_session(session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    description = body.get("description")
    if description is not None:
        store.update_session(session_id=session_id, description=description)

    return {"success": True, "description": description}


@router.delete("/session/{session_id}")
async def delete_session(session_id: str, current_user: User = Depends(get_current_user)):
    """Delete session and cleanup files"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Verify ownership (allow deletion of legacy sessions without user_id)
    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    # Cleanup files
    for key in ["stl_path", "step_path", "drawing_path"]:
        path = session.get(key)
        if path and os.path.exists(path):
            try:
                os.remove(path)
            except:
                pass

    # Cleanup crop files
    for crop in session.get("reference_crops", []):
        crop_path = crop.get("path")
        if crop_path and os.path.exists(crop_path):
            try:
                os.remove(crop_path)
            except:
                pass

    store.delete_session(session_id, user_id=str(current_user.id))

    return {"success": True, "message": "Session deleted"}


# ============================================================================
# REFERENCE CROPS - Store cropped images for LLM reference
# ============================================================================

@router.post("/session/{session_id}/crops")
async def upload_crops(
    session_id: str,
    files: List[UploadFile] = File(..., description="Cropped images to store as references"),
    current_user: User = Depends(get_current_user)
):
    """
    Upload cropped reference images to a session.

    These crops can be referenced during chat refinement to help the LLM
    understand specific parts of the drawing.

    Returns:
        {
            "success": true,
            "crops": [
                {
                    "id": "crop_uuid",
                    "name": "original_filename.png",
                    "url": "/api/hybrid/session/{session_id}/crop/{crop_id}"
                }
            ]
        }
    """
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Create crops directory
    temp_dir = get_session_dir(session_id) / "crops"
    temp_dir.mkdir(parents=True, exist_ok=True)

    # Get existing crops
    existing_crops = session.get("reference_crops", [])
    new_crops = []

    for file in files:
        crop_id = str(uuid.uuid4())
        ext = Path(file.filename).suffix or ".png"
        crop_path = temp_dir / f"{crop_id}{ext}"

        # Save file
        with open(crop_path, "wb") as f:
            content = await file.read()
            f.write(content)

        crop_info = {
            "id": crop_id,
            "name": file.filename or f"crop_{crop_id}{ext}",
            "path": str(crop_path),
            "url": f"/api/hybrid/session/{session_id}/crop/{crop_id}",
            "created_at": datetime.now().isoformat()
        }
        new_crops.append(crop_info)

    # Update session with new crops
    all_crops = existing_crops + new_crops
    store.update_session(session_id, reference_crops=all_crops)

    # Return without path (security)
    return {
        "success": True,
        "crops": [
            {"id": c["id"], "name": c["name"], "url": c["url"]}
            for c in new_crops
        ]
    }


@router.get("/session/{session_id}/drawing")
async def get_session_drawing(session_id: str, current_user: User = Depends(get_current_user)):
    """Serve the session's uploaded drawing (PDFs are served as their converted PNG)."""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    if session.get("user_id") and session["user_id"] != str(current_user.id):
        raise HTTPException(403, "Access denied")

    drawing_path = session.get("drawing_path")
    if not drawing_path or not os.path.exists(drawing_path):
        raise HTTPException(404, "Drawing not found")

    if drawing_path.lower().endswith(".pdf"):
        png_path = drawing_path.rsplit(".", 1)[0] + ".png"
        if not os.path.exists(png_path):
            from app.ai.multi_model_client import _convert_pdf_to_png
            try:
                png_path = _convert_pdf_to_png(drawing_path)
            except ValueError as e:
                raise HTTPException(422, str(e))
        return FileResponse(png_path, media_type="image/png")

    return FileResponse(drawing_path)


@router.get("/session/{session_id}/crop/{crop_id}")
async def get_crop_image(session_id: str, crop_id: str, current_user: User = Depends(get_current_user)):
    """Serve a crop image by ID"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    # Find the crop
    crops = session.get("reference_crops", [])
    crop = next((c for c in crops if c["id"] == crop_id), None)

    if not crop:
        raise HTTPException(404, "Crop not found")

    crop_path = crop.get("path")
    if not crop_path or not os.path.exists(crop_path):
        raise HTTPException(404, "Crop file not found")

    return FileResponse(crop_path)


@router.delete("/session/{session_id}/crop/{crop_id}")
async def delete_crop(session_id: str, crop_id: str, current_user: User = Depends(get_current_user)):
    """Delete a specific crop from a session"""
    store = get_session_store()
    session = store.get_session(session_id)

    if not session:
        raise HTTPException(404, "Session not found")

    crops = session.get("reference_crops", [])
    crop = next((c for c in crops if c["id"] == crop_id), None)

    if not crop:
        raise HTTPException(404, "Crop not found")

    # Delete file
    crop_path = crop.get("path")
    if crop_path and os.path.exists(crop_path):
        try:
            os.remove(crop_path)
        except:
            pass

    # Update session
    new_crops = [c for c in crops if c["id"] != crop_id]
    store.update_session(session_id, reference_crops=new_crops)

    return {"success": True, "message": "Crop deleted"}


# ============================================================================
# MULTI-MODEL SUPPORT
# ============================================================================

@router.get("/models")
async def get_models(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Get list of available AI models for generation.

    Returns models with their availability status based on configured API keys,
    a capabilities list ('text_to_3d', 'image_to_3d'), and usage-derived
    best_for badges ('text_to_3d'/'image_to_3d' where the model currently has
    the top acceptance-weighted score with enough samples).
    """
    from app.ai.multi_model_client import (
        get_available_models,
        get_default_model_for_task,
    )
    from app.services.model_stats_service import best_for
    from app.dependencies.credits import user_can_use_paid_models

    allow_paid = user_can_use_paid_models(db, current_user)
    models = get_available_models()
    winners = best_for(db)  # {'text_to_3d': key, 'image_to_3d': key}
    for m in models:
        m["capabilities"] = (
            ["text_to_3d", "image_to_3d"] if m["supports_vision"] else ["text_to_3d"]
        )
        m["best_for"] = [task for task, key in winners.items() if key == m["id"]]
        m["locked"] = m["cost_tier"] != "free" and not allow_paid

    response.headers["Cache-Control"] = "private, max-age=60"
    return {
        "success": True,
        "models": models,
        # Two defaults: which applies depends on whether the request carries an
        # image. Most free models are text-only, so a single default would send
        # drawings to a model that cannot read them.
        "default": get_default_model_for_task(needs_vision=False, allow_paid=allow_paid),
        "default_vision": get_default_model_for_task(needs_vision=True, allow_paid=allow_paid),
        "can_use_paid": allow_paid,
    }


@router.get("/models/insights")
async def get_model_insights_endpoint(
    current_user: User = Depends(get_super_admin_user),
    db: Session = Depends(get_db),
):
    """Per-model quality stats (admin): generations, success/acceptance/refine
    rates and score per task type, aggregated from the generation event log."""
    from app.services.model_stats_service import compute_best_for, get_model_insights

    insights = get_model_insights(db)
    return {
        "success": True,
        "insights": insights,
        "best_for": compute_best_for(insights),
    }


# ============================================================================
# HEALTH/STATUS
# ============================================================================

@router.get("/health")
async def health():
    """Check hybrid API health and capabilities"""
    # Check OpenSCAD
    try:
        from app.core.scad_executor import check_openscad_available
        openscad_available, openscad_msg = check_openscad_available()
    except:
        openscad_available = False
        openscad_msg = "Not checked"

    # Check AI (OpenRouter)
    try:
        openrouter_key = os.getenv("OPENROUTER_API_KEY")
        ai_available = openrouter_key is not None and len(openrouter_key) > 0
    except:
        ai_available = False

    # Count sessions from database
    try:
        store = get_session_store()
        sessions = store.list_sessions(limit=100)
        active_sessions = len(sessions) if sessions else 0
    except:
        active_sessions = 0

    return {
        "status": "operational",
        "capabilities": {
            "ai_code_generation": ai_available,
            "openscad_execution": openscad_available,
            "step_export": True,  # Always have pythonOCC
        },
        "openscad_status": openscad_msg,
        "active_sessions": active_sessions,
        "endpoints": {
            "generate_from_drawing": "/api/hybrid/generate-from-drawing",
            "generate_from_text": "/api/hybrid/generate-from-text",
            "generate_from_intent": "/api/hybrid/generate-from-intent",
            "create_from_prompt": "/api/hybrid/create-from-prompt",  # NEW: Direct text-to-3D
            "refine": "/api/hybrid/refine/{session_id}",  # NEW: Streamlined refinement
            "chat": "/api/hybrid/chat/{session_id}",
            "execute_code": "/api/hybrid/execute",
            "export_step": "/api/hybrid/export-step/{session_id}",
            "get_session": "/api/hybrid/session/{session_id}",
            "recent_sessions": "/api/hybrid/sessions/recent"
        }
    }
