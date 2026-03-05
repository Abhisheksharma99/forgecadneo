"""
FastAPI endpoints for OCR dimension extraction from engineering drawings.
"""
from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from fastapi.responses import JSONResponse
from app.core.security import get_verified_user
from app.models.user import User
from pydantic import BaseModel
from typing import Dict, Any
import tempfile
from pathlib import Path

from app.ai.ocr_extractor import DrawingOCRExtractor, extract_dimensions_from_base64
from app.schemas.feature_schema import PartDefinition


router = APIRouter(prefix="/api/ocr", tags=["ocr"])


class Base64ImageRequest(BaseModel):
    """Request with base64-encoded image"""
    image_data: str
    preprocess: bool = True


class OCRExtractionResponse(BaseModel):
    """OCR extraction results"""
    success: bool
    dimensions: list
    features: list
    metadata: Dict[str, Any]
    confidence: float
    warnings: list[str] = []


@router.post("/extract-from-upload", response_model=OCRExtractionResponse)
async def extract_from_upload(
    file: UploadFile = File(...),
    current_user: User = Depends(get_verified_user),
) -> OCRExtractionResponse:
    """
    Extract dimensions from uploaded drawing image.

    Process:
    1. Image preprocessing (deskew, enhance contrast)
    2. OCR text extraction (Tesseract)
    3. Dimension parsing (Ø10, R5, 25mm, etc.)
    4. Feature detection (holes, fillets, threads)

    Args:
        file: Engineering drawing image (JPG, PNG, PDF)

    Returns:
        OCRExtractionResponse with extracted dimensions and features
    """
    if not file.content_type.startswith('image/'):
        raise HTTPException(status_code=400, detail="File must be an image")

    # Save uploaded file temporarily
    with tempfile.NamedTemporaryFile(delete=False, suffix=Path(file.filename).suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        extractor = DrawingOCRExtractor()
        result = extractor.extract_from_image(tmp_path, preprocess=True)

        warnings = []

        # Check confidence
        if result['confidence'] < 0.5:
            warnings.append(
                f"Low OCR confidence ({result['confidence']*100:.0f}%) - "
                "verify all dimensions manually"
            )

        # Check if dimensions found
        if len(result['dimensions']) == 0:
            warnings.append("No dimensions detected - drawing may be unclear or hand-drawn")

        return OCRExtractionResponse(
            success=True,
            dimensions=result['dimensions'],
            features=result['features'],
            metadata=result['metadata'],
            confidence=result['confidence'],
            warnings=warnings
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"OCR extraction failed: {str(e)}")

    finally:
        Path(tmp_path).unlink(missing_ok=True)


@router.post("/extract-from-base64", response_model=OCRExtractionResponse)
async def extract_from_base64(request: Base64ImageRequest, current_user: User = Depends(get_verified_user)) -> OCRExtractionResponse:
    """
    Extract dimensions from base64-encoded image (from frontend canvas).

    Args:
        request: Base64ImageRequest with image data

    Returns:
        OCRExtractionResponse with extracted data
    """
    try:
        result = extract_dimensions_from_base64(
            request.image_data,
            preprocess=request.preprocess
        )

        if 'error' in result:
            raise HTTPException(status_code=500, detail=result['error'])

        warnings = []
        if result['confidence'] < 0.5:
            warnings.append("Low confidence - manual verification required")

        return OCRExtractionResponse(
            success=True,
            dimensions=result['dimensions'],
            features=result['features'],
            metadata=result['metadata'],
            confidence=result['confidence'],
            warnings=warnings
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"OCR failed: {str(e)}")


@router.post("/generate-part-definition")
async def generate_part_definition_from_ocr(
    file: UploadFile = File(...),
    current_user: User = Depends(get_verified_user),
) -> Dict[str, Any]:
    """
    EXPERIMENTAL: Generate PartDefinition from drawing OCR.

    ⚠️ WARNING: This is highly experimental and REQUIRES manual verification.
    AI cannot reliably infer 3D geometry from 2D drawings without context.

    Use this as a starting point only - always validate and correct the output.

    Args:
        file: Engineering drawing image

    Returns:
        PartDefinition (UNVERIFIED - for editing, not direct use)
    """
    with tempfile.NamedTemporaryFile(delete=False, suffix=Path(file.filename).suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        extractor = DrawingOCRExtractor()
        ocr_result = extractor.extract_from_image(tmp_path, preprocess=True)

        part_def = extractor.generate_part_definition_from_ocr(
            ocr_result,
            part_name=Path(file.filename).stem
        )

        return {
            "success": True,
            "part_definition": part_def.model_dump(),
            "ocr_data": ocr_result,
            "warnings": [
                "⚠️ EXPERIMENTAL FEATURE",
                "This part definition is AI-generated and UNVERIFIED",
                "Manually review ALL dimensions and features before geometry generation",
                "Missing features may not be detected (fillets, chamfers, etc.)",
                f"OCR confidence: {ocr_result['confidence']*100:.0f}%"
            ]
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Part generation failed: {str(e)}")

    finally:
        Path(tmp_path).unlink(missing_ok=True)




@router.get("/health")
async def ocr_health_check():
    """Check if OCR dependencies are available"""
    from app.config.settings import settings, is_ai_vision_available

    try:
        from app.ai.ocr_extractor import HAS_VISION
        import pytesseract

        # Try to get Tesseract version
        try:
            version = pytesseract.get_tesseract_version()
            tesseract_available = True
        except:
            version = None
            tesseract_available = False

        # Check AI vision availability
        ai_vision_configured = is_ai_vision_available()

        return {
            "status": "healthy" if (HAS_VISION and tesseract_available) else "degraded",
            "opencv_available": HAS_VISION,
            "tesseract_available": tesseract_available,
            "tesseract_version": str(version) if version else None,
            "ai_vision_available": ai_vision_configured,
            "ai_vision_model": settings.ai_vision_model if ai_vision_configured else None,
            "message": "OCR ready" if (HAS_VISION and tesseract_available) else
                      "Install: apt-get install tesseract-ocr && pip install pytesseract opencv-python"
        }

    except Exception as e:
        return {
            "status": "error",
            "error": str(e)
        }
