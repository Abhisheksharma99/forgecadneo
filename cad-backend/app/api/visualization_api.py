"""
Visualization API - Visual feedback for every step

This provides all the endpoints needed for frontend to show:
- OpenCV preprocessing results
- Detected view bounding boxes
- Cropped view gallery
- Dimension annotations
- Comparison views
"""
from fastapi import APIRouter, HTTPException, Query, Depends
from fastapi.responses import FileResponse
from app.core.security import get_current_user
from app.models.user import User
from pathlib import Path
from typing import Dict, Any
import os

from app.vision.image_preprocessor import ImagePreprocessor
from app.vision.view_annotator import ViewAnnotator
from app.vision.dimension_annotator import DimensionAnnotator


router = APIRouter(prefix="/api/visualize", tags=["visualization"])


# Helper to get session data from correct_flow
def get_session_data(session_id: str) -> Dict[str, Any]:
    """Get session data from correct_flow sessions"""
    from app.api.correct_flow_api import sessions

    if session_id not in sessions:
        raise HTTPException(404, f"Session '{session_id}' not found")

    return sessions[session_id]


@router.get("/preprocessing/{session_id}")
async def visualize_preprocessing(session_id: str, current_user: User = Depends(get_current_user)):
    """
    VISUALIZATION 1: Show OpenCV preprocessing steps

    Returns URLs to:
    - Original image
    - Enhanced (CLAHE)
    - Denoised
    - Edge detected
    - Binary
    - Deskewed
    - Comparison (original vs enhanced)
    """
    session = get_session_data(session_id)
    drawing_path = session["drawing_path"]

    # Create output directory
    viz_dir = Path(drawing_path).parent / "preprocessing"
    viz_dir.mkdir(exist_ok=True)

    # Run preprocessing
    preprocessor = ImagePreprocessor()
    results = preprocessor.preprocess_drawing(drawing_path, str(viz_dir))

    # Create comparison image
    comparison_path = viz_dir / "comparison.png"
    preprocessor.create_comparison_image(
        results["original"],
        results["enhanced"],
        str(comparison_path)
    )

    # Convert paths to URLs
    session_id_safe = session_id.replace("/", "_")

    return {
        "session_id": session_id,
        "images": {
            "original": f"/api/visualize/image/{session_id}/preprocessing/01_original.png",
            "enhanced": f"/api/visualize/image/{session_id}/preprocessing/02_enhanced.png",
            "denoised": f"/api/visualize/image/{session_id}/preprocessing/03_denoised.png",
            "edges": f"/api/visualize/image/{session_id}/preprocessing/04_edges.png",
            "binary": f"/api/visualize/image/{session_id}/preprocessing/05_binary.png",
            "deskewed": f"/api/visualize/image/{session_id}/preprocessing/06_deskewed.png",
            "final": f"/api/visualize/image/{session_id}/preprocessing/07_final_preprocessed.png",
            "comparison": f"/api/visualize/image/{session_id}/preprocessing/comparison.png"
        },
        "steps_applied": results["steps_applied"],
        "skew_angle": results.get("skew_angle", 0.0)
    }


@router.get("/detected-views/{session_id}")
async def visualize_detected_views(session_id: str, current_user: User = Depends(get_current_user)):
    """
    VISUALIZATION 2: Show detected views with colored bounding boxes

    Returns:
    - Annotated full image with all views highlighted
    - Legend showing color coding
    - Individual view crops
    - Thumbnails
    """
    session = get_session_data(session_id)
    drawing_path = session["drawing_path"]
    views = session.get("views_detected", [])

    if not views:
        raise HTTPException(400, "No views detected yet. Run step1 first.")

    # Create output directory
    viz_dir = Path(drawing_path).parent / "view_detection"
    viz_dir.mkdir(exist_ok=True)

    # Create annotations
    annotator = ViewAnnotator()
    viz_results = annotator.create_multi_view_visualization(
        drawing_path,
        views,
        str(viz_dir)
    )

    # Create legend
    legend_path = viz_dir / "legend.png"
    annotator.create_legend(views, str(legend_path))

    return {
        "session_id": session_id,
        "annotated_full": f"/api/visualize/image/{session_id}/view_detection/views_annotated.png",
        "legend": f"/api/visualize/image/{session_id}/view_detection/legend.png",
        "views": [
            {
                "id": view["id"],
                "type": view["type"],
                "crop_url": f"/api/visualize/image/{session_id}/view_detection/crop_{view['id']}.png",
                "thumbnail_url": f"/api/visualize/image/{session_id}/view_detection/thumb_{view['id']}.png",
                "confidence": view["confidence"],
                "bbox": view["bbox"]
            }
            for view in views
        ]
    }


@router.get("/dimensions-overlay/{session_id}/{view_id}")
async def visualize_dimensions_overlay(session_id: str, view_id: str, current_user: User = Depends(get_current_user)):
    """
    VISUALIZATION 3: Show extracted dimensions overlaid on cropped view

    Returns:
    - Annotated image with dimension highlights
    - Legend
    - Comparison (original vs annotated)
    - Dimension list
    """
    session = get_session_data(session_id)

    dimensions_data = session.get("dimensions", {})
    if view_id not in dimensions_data:
        raise HTTPException(404, f"No dimensions extracted for view '{view_id}'")

    view_dims = dimensions_data[view_id]
    dimensions = view_dims.get("dimensions", [])

    # Get cropped view image
    crop_path = Path(session["drawing_path"]).parent / f"crop_{view_id}.png"

    if not crop_path.exists():
        raise HTTPException(404, f"Cropped view not found: {crop_path}")

    # Create output directory
    viz_dir = Path(session["drawing_path"]).parent / "dimension_annotations" / view_id
    viz_dir.mkdir(parents=True, exist_ok=True)

    # Create annotations
    annotator = DimensionAnnotator()
    viz_results = annotator.create_full_annotation_report(
        str(crop_path),
        dimensions,
        str(viz_dir),
        view_id
    )

    return {
        "session_id": session_id,
        "view_id": view_id,
        "annotated": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_annotated.png",
        "legend": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_legend.png",
        "comparison": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_comparison.png",
        "dimension_list": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_dimension_list.png",
        "dimensions_count": len(dimensions),
        "dimensions": dimensions
    }


@router.get("/cropped-gallery/{session_id}")
async def get_cropped_gallery(session_id: str, current_user: User = Depends(get_current_user)):
    """
    VISUALIZATION 4: Gallery of all cropped views

    Returns:
    - List of all cropped views with thumbnails
    - Metadata for each view
    """
    session = get_session_data(session_id)
    views = session.get("views_confirmed") or session.get("views_detected", [])

    if not views:
        raise HTTPException(400, "No views available")

    gallery = []

    for view in views:
        view_id = view["id"]

        gallery.append({
            "id": view_id,
            "type": view["type"],
            "confidence": view.get("confidence", 0.0),
            "confirmed": view.get("confirmed", False),
            "crop_url": f"/api/correct-flow/step2/cropped-view/{session_id}/{view_id}",
            "thumbnail_url": f"/api/visualize/image/{session_id}/view_detection/thumb_{view_id}.png",
            "bbox": view["bbox"],
            "label": view.get("label")
        })

    return {
        "session_id": session_id,
        "total_views": len(gallery),
        "views": gallery
    }


@router.get("/comparison/{session_id}")
async def get_full_comparison(session_id: str, current_user: User = Depends(get_current_user)):
    """
    VISUALIZATION 5: Complete comparison view

    Shows:
    - Original drawing
    - Preprocessed drawing
    - Detected views annotated
    - All dimension overlays
    """
    session = get_session_data(session_id)
    drawing_path = session["drawing_path"]
    base_dir = Path(drawing_path).parent

    # Collect all available visualizations
    comparison = {
        "session_id": session_id,
        "original": f"/api/visualize/image/{session_id}/01_original.png",
        "views": {},
        "dimensions": {}
    }

    # Check for preprocessing
    if (base_dir / "preprocessing").exists():
        comparison["preprocessing"] = {
            "enhanced": f"/api/visualize/image/{session_id}/preprocessing/02_enhanced.png",
            "comparison": f"/api/visualize/image/{session_id}/preprocessing/comparison.png"
        }

    # Check for view detection
    if (base_dir / "view_detection").exists():
        comparison["views"]["annotated"] = f"/api/visualize/image/{session_id}/view_detection/views_annotated.png"

    # Check for dimension annotations
    if (base_dir / "dimension_annotations").exists():
        views = session.get("views_confirmed") or session.get("views_detected", [])
        for view in views:
            view_id = view["id"]
            dim_dir = base_dir / "dimension_annotations" / view_id

            if dim_dir.exists():
                comparison["dimensions"][view_id] = {
                    "annotated": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_annotated.png",
                    "comparison": f"/api/visualize/image/{session_id}/dimension_annotations/{view_id}/{view_id}_comparison.png"
                }

    return comparison


@router.get("/image/{session_id}/{path:path}")
async def get_visualization_image(session_id: str, path: str, current_user: User = Depends(get_current_user)):
    """
    Serve visualization images

    This is a helper endpoint to serve all generated visualization images
    """
    session = get_session_data(session_id)
    base_dir = Path(session["drawing_path"]).parent

    # Construct full path
    image_path = base_dir / path

    if not image_path.exists():
        raise HTTPException(404, f"Image not found: {path}")

    # Security: ensure path is within session directory
    if not str(image_path.resolve()).startswith(str(base_dir.resolve())):
        raise HTTPException(403, "Access denied")

    return FileResponse(
        path=image_path,
        media_type="image/png"
    )


@router.get("/health")
async def visualization_health():
    """Health check for visualization API"""
    return {
        "status": "operational",
        "available_visualizations": [
            "preprocessing",
            "detected-views",
            "dimensions-overlay",
            "cropped-gallery",
            "comparison"
        ],
        "message": "Visualization API ready"
    }
