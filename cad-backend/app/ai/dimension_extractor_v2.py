"""
Dimension Extractor V2 - TEXT AND SYMBOLS ONLY

This agent extracts dimensions from engineering drawing views.

CRITICAL RULES (from the document):
1. OCR extracts ONLY text + symbols
2. NO geometry inference
3. NO axis guessing
4. NO dimension-to-face mapping

This runs AFTER view confirmation (STEP 3 in the pipeline).
"""
from typing import Dict, List, Any, Optional
from dataclasses import dataclass
from enum import Enum
import json
import base64
from pathlib import Path


class DimensionType(str, Enum):
    """Types of dimensions"""
    LINEAR = "linear"
    DIAMETER = "diameter"
    RADIUS = "radius"
    ANGULAR = "angular"
    CHAMFER = "chamfer"
    THREAD = "thread"


class SymbolType(str, Enum):
    """Engineering symbols"""
    DIAMETER = "Ø"
    RADIUS = "R"
    SQUARE = "□"
    DEPTH = "↧"
    COUNTERBORE = "⌴"
    COUNTERSINK = "⌵"
    THREAD = "M"


@dataclass
class ExtractedDimension:
    """A dimension extracted from OCR"""
    value: float  # Numeric value in mm
    type: DimensionType
    symbol: Optional[str] = None  # Symbol (Ø, R, etc.)
    tolerance_upper: Optional[float] = None
    tolerance_lower: Optional[float] = None
    text_raw: str = ""  # Raw OCR text
    confidence: float = 0.0
    location_hint: Optional[str] = None  # Descriptive hint (not coordinates)


class DimensionExtractorV2:
    """
    Dimension extractor that ONLY extracts text and symbols.

    Does NOT:
    - Infer geometry
    - Map dimensions to faces
    - Guess axes
    - Create 3D coordinates
    """

    EXTRACTION_PROMPT = """You are an expert manufacturing engineer analyzing an engineering drawing view.

TASK: Extract geometric structure and dimensions from this view.

⚠️ CRITICAL RULES TO AVOID CHAOTIC ANNOTATIONS:
1. Extract each dimension ONLY ONCE - do not duplicate
2. If a dimension appears multiple times in the view, pick the clearest one
3. Ignore construction lines, centerlines, and reference dimensions
4. Skip dimensions that are illegible or partially obscured
5. Focus on PRIMARY dimensions that define the part geometry

STEP 1 - IDENTIFY BASE GEOMETRY (What is the part's profile/outline in this view?):
- "rectangle" → The part outline is rectangular (plates, blocks, brackets)
- "circle" → The part outline is circular (shafts, pins, discs when viewed from end)
- "polygon" → Regular polygon (hex, octagon)
- "complex" → Irregular/complex outline

STEP 2 - EXTRACT BASE DIMENSIONS (Overall size of the part profile):
- For rectangle: width (horizontal) and height (vertical) - ONLY the largest dimensions
- For circle: diameter - ONLY the main diameter
- For polygon: across-flats dimension
- Skip redundant or reference dimensions

STEP 3 - IDENTIFY FEATURES (Holes, pockets, bosses, slots IN/ON the base shape):
- Circular holes (through or blind)
- Rectangular pockets/slots
- Bosses (raised features)
- Fillets/chamfers
- Position: describe location (e.g., "top_left_corner", "center", "right_edge")

STEP 4 - EXTRACT ALL DIMENSIONS (UNIQUE VALUES ONLY):
- Dimension values (convert to mm if needed)
- Symbols (Ø for diameter, R for radius, □ for square)
- Tolerances
- What each dimension measures (base, feature, position, etc.)
- Bounding box [x, y, width, height] of where dimension text appears in image
- ⚠️ DO NOT extract the same value twice - keep only the most legible instance

OUTPUT FORMAT (JSON only):
{
  "base_geometry": {
    "type": "rectangle",
    "description": "Rectangular plate profile"
  },
  "base_dimensions": {
    "width": 450.0,
    "height": 300.0,
    "confidence": 0.95
  },
  "features": [
    {
      "type": "circular_hole",
      "diameter": 25.0,
      "position": "top_left_corner",
      "distance_from_left_edge": 50.0,
      "distance_from_top_edge": 50.0,
      "confidence": 0.92
    }
  ],
  "dimensions": [
    {
      "value": 450.0,
      "type": "linear",
      "symbol": null,
      "tolerance_upper": null,
      "tolerance_lower": null,
      "text_raw": "450",
      "confidence": 0.95,
      "measures": "base_width",
      "bbox": [230, 720, 80, 25]
    },
    {
      "value": 300.0,
      "type": "linear",
      "symbol": null,
      "text_raw": "300",
      "confidence": 0.95,
      "measures": "base_height",
      "bbox": [720, 350, 60, 25]
    },
    {
      "value": 25.0,
      "type": "diameter",
      "symbol": "Ø",
      "text_raw": "Ø25",
      "confidence": 0.92,
      "measures": "hole_diameter",
      "bbox": [180, 150, 50, 30]
    },
    {
      "value": 50.0,
      "type": "linear",
      "text_raw": "50",
      "confidence": 0.90,
      "measures": "hole_position_horizontal",
      "bbox": [120, 200, 40, 25]
    }
  ],
  "symbols": [
    {
      "type": "tolerance",
      "value": "±0.1 mm",
      "applies_to": "general"
    }
  ],
  "notes": [
    "MATERIAL: EN-19",
    "ALL FILLETS R5 UNLESS NOTED"
  ],
  "warnings": [
    "Dimension at corner partially obscured - confidence 0.6"
  ]
}

EXAMPLES:

Example 1 - Rectangular Plate with Hole:
View shows: Rectangle 450x300mm with Ø25 hole at corner
{
  "base_geometry": {"type": "rectangle", "description": "Flat plate"},
  "base_dimensions": {"width": 450.0, "height": 300.0},
  "features": [{"type": "circular_hole", "diameter": 25.0, "position": "corner"}]
}

Example 2 - Circular Shaft Profile:
View shows: Circle Ø185mm (this is the shaft's cross-section)
{
  "base_geometry": {"type": "circle", "description": "Shaft cross-section"},
  "base_dimensions": {"diameter": 185.0},
  "features": []
}

Example 3 - Rectangular Block Side View:
View shows: Rectangle 55mm height (side profile of block)
{
  "base_geometry": {"type": "rectangle", "description": "Side profile"},
  "base_dimensions": {"width": null, "height": 55.0},
  "features": []
}

CRITICAL RULES:
- base_geometry describes the PART OUTLINE, not features within it
- A circle IN a rectangle is a FEATURE (hole), not base geometry
- If you see a rectangular outline → base_geometry.type = "rectangle"
- If you see a circular outline → base_geometry.type = "circle"
- Mark unclear OCR with confidence < 0.7

Return ONLY valid JSON."""

    def __init__(self, openai_client=None):
        """
        Initialize dimension extractor.

        Args:
            openai_client: OpenAI client for vision API
        """
        self.client = openai_client

    def extract_from_view(
        self,
        cropped_view_path: str,
        view_id: str
    ) -> Dict[str, Any]:
        """
        Extract dimensions from a cropped view.

        Args:
            cropped_view_path: Path to cropped view image
            view_id: ID of the view (e.g., "front", "section_a")

        Returns:
            Dict with extracted dimensions, symbols, notes, warnings
        """
        if not self.client:
            return {
                "success": False,
                "view_id": view_id,
                "dimensions": [],
                "warnings": ["OpenAI client not configured"]
            }

        try:
            # Read and encode image
            image_data = Path(cropped_view_path).read_bytes()
            image_b64 = base64.b64encode(image_data).decode('utf-8')

            # Determine image type
            ext = Path(cropped_view_path).suffix.lower()
            mime_type = {
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg'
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
                                "text": self.EXTRACTION_PROMPT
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
                max_tokens=3000,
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

            result = json.loads(content)

            # Add view_id to result
            result["success"] = True
            result["view_id"] = view_id

            # Validate dimensions
            warnings = result.get("warnings", [])
            dimensions = result.get("dimensions", [])

            # Warn if no dimensions found
            if not dimensions:
                warnings.append(
                    f"⚠️ No dimensions extracted from view '{view_id}'. "
                    "Possible causes: (1) Drawing has no dimension labels, (2) Image is unclear, "
                    "(3) AI vision failed. Skeleton will use default dimensions (50mm dia x 100mm length). "
                    "You can edit parameters in Step 5 or retry with a clearer/labeled drawing."
                )

            for dim in dimensions:
                if dim.get("confidence", 0) < 0.7:
                    warnings.append(
                        f"Low confidence dimension in {view_id}: {dim.get('text_raw', 'unknown')}"
                    )

            result["warnings"] = warnings

            return result

        except Exception as e:
            return {
                "success": False,
                "view_id": view_id,
                "dimensions": [],
                "symbols": [],
                "notes": [],
                "warnings": [f"Dimension extraction failed for {view_id}: {str(e)}"]
            }

    def merge_multi_view_dimensions(
        self,
        view_dimensions: Dict[str, Dict[str, Any]]
    ) -> Dict[str, Any]:
        """
        Merge dimensions from multiple views.

        This does NOT create geometry - it just consolidates dimension lists.

        Args:
            view_dimensions: Dict of {view_id: extraction_result}

        Returns:
            Consolidated dimension data
        """
        all_dimensions = []
        all_symbols = []
        all_notes = []
        all_warnings = []

        for view_id, result in view_dimensions.items():
            # Add view context to each dimension
            for dim in result.get("dimensions", []):
                dim["source_view"] = view_id
                all_dimensions.append(dim)

            for symbol in result.get("symbols", []):
                symbol["source_view"] = view_id
                all_symbols.append(symbol)

            all_notes.extend(result.get("notes", []))
            all_warnings.extend(result.get("warnings", []))

        # Detect potential duplicates (same value, same type, different views)
        duplicates = []
        seen = {}
        for dim in all_dimensions:
            key = (dim["value"], dim["type"])
            if key in seen:
                duplicates.append({
                    "dimension": dim,
                    "also_in_view": seen[key]["source_view"]
                })
            else:
                seen[key] = dim

        if duplicates:
            all_warnings.append(
                f"Found {len(duplicates)} potentially duplicate dimensions across views - "
                "this is normal for multi-view drawings"
            )

        return {
            "success": True,
            "total_dimensions": len(all_dimensions),
            "dimensions": all_dimensions,
            "symbols": all_symbols,
            "notes": all_notes,
            "warnings": all_warnings,
            "duplicate_candidates": duplicates
        }
