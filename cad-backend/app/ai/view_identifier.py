"""
View Identification Agent - STEP 1 of the correct pipeline

This agent identifies views (front, top, section, detail) from engineering drawings.

CRITICAL RULES:
1. NEVER generate geometry
2. ONLY return bounding boxes and metadata
3. NO dimension-to-face mapping
4. NO axis inference
5. Output requires human confirmation before proceeding
"""
from typing import Dict, List, Any, Optional
from dataclasses import dataclass
from enum import Enum
import json
import base64
from pathlib import Path


class ViewType(str, Enum):
    """Types of engineering drawing views"""
    ORTHOGRAPHIC_FRONT = "orthographic_front"
    ORTHOGRAPHIC_TOP = "orthographic_top"
    ORTHOGRAPHIC_SIDE = "orthographic_side"
    SECTION = "section"
    DETAIL = "detail"
    ISOMETRIC = "isometric"
    AUXILIARY = "auxiliary"
    UNKNOWN = "unknown"


@dataclass
class ViewBoundingBox:
    """Bounding box for a detected view"""
    x: int  # Left coordinate in pixels
    y: int  # Top coordinate in pixels
    width: int  # Width in pixels
    height: int  # Height in pixels


@dataclass
class DetectedView:
    """A detected view from the drawing"""
    id: str  # Unique identifier (e.g., "front", "section_a")
    view_type: ViewType
    bbox: ViewBoundingBox
    confidence: float  # 0.0 to 1.0
    label: Optional[str] = None  # Label text if found (e.g., "SECTION A-A")
    projection_relationship: Optional[str] = None  # Relationship to other views


@dataclass
class ViewIdentificationResult:
    """Result from view identification"""
    success: bool
    views: List[DetectedView]
    warnings: List[str]
    metadata: Dict[str, Any]


class ViewIdentificationAgent:
    """
    Agent for identifying views in engineering drawings.

    Returns ONLY:
    - Bounding boxes
    - View types
    - Confidence scores
    - View labels

    Does NOT return:
    - Geometry
    - Dimension mappings
    - 3D coordinates
    """

    IDENTIFICATION_PROMPT = """You are an expert engineering drawing analyst.

TASK: Identify all views in this engineering drawing.

ANALYZE:
1. Locate each distinct view (front, top, side, sections, details)
2. Identify view labels (e.g., "SECTION A-A", "DETAIL B", "VIEW FROM C")
3. Determine view type (orthographic, section, detail, isometric)
4. Detect projection relationships between views
5. Provide bounding box coordinates for each view

CRITICAL RULES:
- DO NOT analyze geometry
- DO NOT extract dimensions
- DO NOT infer 3D structure
- ONLY identify view boundaries and labels

OUTPUT FORMAT (JSON only):
{
  "views": [
    {
      "id": "front",
      "type": "orthographic_front",
      "bbox": {
        "x": 120,
        "y": 80,
        "width": 860,
        "height": 540
      },
      "confidence": 0.96,
      "label": null,
      "projection_relationship": null
    },
    {
      "id": "section_a",
      "type": "section",
      "bbox": {
        "x": 1050,
        "y": 200,
        "width": 500,
        "height": 480
      },
      "confidence": 0.93,
      "label": "SECTION A-A",
      "projection_relationship": "sectioned_from_front"
    },
    {
      "id": "detail_b",
      "type": "detail",
      "bbox": {
        "x": 1600,
        "y": 100,
        "width": 300,
        "height": 300
      },
      "confidence": 0.89,
      "label": "DETAIL B (SCALE 2:1)",
      "projection_relationship": "detail_of_front"
    }
  ],
  "metadata": {
    "total_views": 3,
    "has_sections": true,
    "has_details": true,
    "drawing_standard": "ISO" or "ASME",
    "scale_info": "1:1 unless noted"
  }
}

IMPORTANT:
- If a view boundary is unclear, mark confidence < 0.7
- Include ALL views, even auxiliary or partial views
- Use descriptive IDs ("front", "top", "section_a_a", "detail_c")
- Bounding boxes should tightly contain the view (not including dimensions)

Analyze the drawing and return JSON only."""

    def __init__(self, openai_client=None):
        """
        Initialize view identification agent.

        Args:
            openai_client: OpenAI client for vision API
        """
        self.client = openai_client

    def identify_views(self, image_path: str) -> ViewIdentificationResult:
        """
        Identify all views in an engineering drawing.

        Args:
            image_path: Path to engineering drawing image

        Returns:
            ViewIdentificationResult with detected views
        """
        if not self.client:
            return ViewIdentificationResult(
                success=False,
                views=[],
                warnings=["OpenAI client not configured"],
                metadata={}
            )

        try:
            # Read and encode image
            image_data = Path(image_path).read_bytes()
            image_b64 = base64.b64encode(image_data).decode('utf-8')

            # Determine image type
            ext = Path(image_path).suffix.lower()
            mime_type = {
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.pdf': 'application/pdf'
            }.get(ext, 'image/png')

            # Call OpenAI Vision API
            response = self.client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": self.IDENTIFICATION_PROMPT
                            },
                            {
                                "type": "image_url",
                                "image_url": {
                                    "url": f"data:{mime_type};base64,{image_b64}"
                                }
                            }
                        ]
                    }
                ],
                max_tokens=2000,
                temperature=0.1
            )

            # Parse response
            content = response.choices[0].message.content.strip()

            # Extract JSON from markdown if needed
            if content.startswith("```"):
                content = content.split("```")[1]
                if content.startswith("json"):
                    content = content[4:]
                content = content.strip()

            result_data = json.loads(content)

            # Convert to DetectedView objects
            views = []
            for view_dict in result_data.get("views", []):
                bbox_dict = view_dict.get("bbox", {})
                bbox = ViewBoundingBox(
                    x=bbox_dict.get("x", 0),
                    y=bbox_dict.get("y", 0),
                    width=bbox_dict.get("width", 0),
                    height=bbox_dict.get("height", 0)
                )

                view = DetectedView(
                    id=view_dict.get("id", "unknown"),
                    view_type=ViewType(view_dict.get("type", "unknown")),
                    bbox=bbox,
                    confidence=view_dict.get("confidence", 0.0),
                    label=view_dict.get("label"),
                    projection_relationship=view_dict.get("projection_relationship")
                )
                views.append(view)

            # Warnings for low-confidence views
            warnings = []
            for view in views:
                if view.confidence < 0.7:
                    warnings.append(
                        f"View '{view.id}' has low confidence ({view.confidence:.2f}) - "
                        "requires manual verification"
                    )

            if not views:
                warnings.append("No views detected - drawing may be non-standard or unclear")

            return ViewIdentificationResult(
                success=True,
                views=views,
                warnings=warnings,
                metadata=result_data.get("metadata", {})
            )

        except Exception as e:
            return ViewIdentificationResult(
                success=False,
                views=[],
                warnings=[f"View identification failed: {str(e)}"],
                metadata={}
            )

    def crop_view(self, image_path: str, view: DetectedView, output_path: str):
        """
        Crop a specific view from the drawing for dimension extraction.

        Args:
            image_path: Path to original drawing
            view: DetectedView to crop
            output_path: Where to save cropped image
        """
        try:
            from PIL import Image

            img = Image.open(image_path)
            bbox = view.bbox

            cropped = img.crop((
                bbox.x,
                bbox.y,
                bbox.x + bbox.width,
                bbox.y + bbox.height
            ))

            cropped.save(output_path)

        except Exception as e:
            raise RuntimeError(f"Failed to crop view '{view.id}': {str(e)}")
