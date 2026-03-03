"""
OCR-based dimension extraction from engineering drawings.
Uses Tesseract OCR + Computer Vision to extract measurements and features.
"""
from __future__ import annotations
import re
from typing import List, Dict, Any, Optional, Tuple, TYPE_CHECKING
from pathlib import Path
import base64

if TYPE_CHECKING:
    import numpy as np

try:
    import cv2
    import numpy as np
    import pytesseract
    HAS_VISION = True
except ImportError:
    HAS_VISION = False
    np = None  # type: ignore

from app.schemas.feature_schema import Point3D, PartDefinition, Feature


class DrawingOCRExtractor:
    """
    Extract parametric CAD data from 2D engineering drawings.
    Pipeline: Image preprocessing → OCR → Dimension parsing → Feature classification
    """

    def __init__(self):
        if not HAS_VISION:
            raise ImportError(
                "Vision dependencies not installed. "
                "Install: pip install opencv-python pytesseract"
            )

    def extract_from_image(
        self,
        image_path: str | Path,
        preprocess: bool = True
    ) -> Dict[str, Any]:
        """
        Extract dimensions and features from engineering drawing image.

        Args:
            image_path: Path to drawing image (JPG, PNG, PDF)
            preprocess: Whether to apply image enhancement

        Returns:
            Dict with extracted data:
            {
                "dimensions": [{"value": 25.0, "unit": "mm", "position": (x, y)}, ...],
                "features": ["hole", "fillet", ...],
                "text_regions": [...],
                "raw_ocr": "...",
            }
        """
        # Load image
        img = cv2.imread(str(image_path))
        if img is None:
            raise ValueError(f"Failed to load image: {image_path}")

        # Preprocess for OCR
        if preprocess:
            img = self._preprocess_drawing(img)

        # Run OCR
        ocr_data = pytesseract.image_to_data(
            img,
            output_type=pytesseract.Output.DICT,
            config='--psm 6'  # Assume uniform block of text
        )

        # Extract dimensions
        dimensions = self._extract_dimensions(ocr_data, img.shape)

        # Detect features
        features = self._detect_features(img, ocr_data)

        # Extract drawing metadata
        metadata = self._extract_metadata(ocr_data)

        return {
            "dimensions": dimensions,
            "features": features,
            "metadata": metadata,
            "raw_ocr": pytesseract.image_to_string(img),
            "confidence": self._calculate_confidence(ocr_data),
        }

    def _preprocess_drawing(self, img: np.ndarray) -> np.ndarray:
        """
        Enhance drawing image for better OCR.
        - Convert to grayscale
        - Increase contrast
        - Denoise
        - Binarize
        """
        # Convert to grayscale
        if len(img.shape) == 3:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        else:
            gray = img.copy()

        # Increase contrast (CLAHE)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)

        # Denoise
        denoised = cv2.fastNlMeansDenoising(enhanced, h=10)

        # Adaptive threshold (better for drawings with varying lighting)
        binary = cv2.adaptiveThreshold(
            denoised, 255,
            cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY,
            11, 2
        )

        return binary

    def _extract_dimensions(
        self,
        ocr_data: Dict[str, List],
        img_shape: Tuple[int, int, int]
    ) -> List[Dict[str, Any]]:
        """
        Extract numerical dimensions from OCR text.
        Patterns: "Ø10", "25mm", "R5", "100.0", "M8x1.25"
        """
        dimensions = []

        # Combine OCR words
        for i, text in enumerate(ocr_data['text']):
            if not text.strip():
                continue

            confidence = ocr_data['conf'][i]
            if confidence < 30:  # Skip low-confidence text
                continue

            x = ocr_data['left'][i]
            y = ocr_data['top'][i]

            # Dimension patterns
            patterns = [
                # Diameter: Ø10, Φ25, D50, Dia 10
                (r'(?:[ØΦD]|Dia\.?)\s*(\d+(?:\.\d+)?)', 'diameter'),

                # Radius: R5, r2.5, Rad 5
                (r'(?:[Rr]|Rad\.?)\s*(\d+(?:\.\d+)?)', 'radius'),

                # Length: 100mm, 25.0, 150 mm, Length 100
                (r'(?:Length|L|Len)?\s*(\d+(?:\.\d+)?)\s*(?:mm|MM)?', 'dimension'),

                # Thread: M8x1.25, M10, M 8
                (r'M\s*(\d+)(?:\s*[xX]\s*(\d+(?:\.\d+)?))?', 'thread'),

                # Angle: 45°, 90 deg, 45d
                (r'(\d+(?:\.\d+)?)\s*(?:[°deg]|deg|d\b)', 'angle'),
            ]

            for pattern, dim_type in patterns:
                match = re.search(pattern, text, re.IGNORECASE)
                if match:
                    value = float(match.group(1))
                    dimensions.append({
                        "value": value,
                        "type": dim_type,
                        "unit": "mm" if dim_type in ['diameter', 'radius', 'dimension'] else "deg",
                        "position": {"x": x, "y": y},
                        "raw_text": text,
                        "confidence": confidence / 100.0,
                    })

        return dimensions

    def _detect_features(
        self,
        img: np.ndarray,
        ocr_data: Dict[str, List]
    ) -> List[str]:
        """
        Detect CAD features from drawing (circles = holes, rectangles = slots, etc.)
        """
        features = []

        # Convert to grayscale if needed
        if len(img.shape) == 3:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        else:
            gray = img

        # Detect circles (holes)
        circles = cv2.HoughCircles(
            gray,
            cv2.HOUGH_GRADIENT,
            dp=1,
            minDist=20,
            param1=50,
            param2=30,
            minRadius=5,
            maxRadius=100
        )

        if circles is not None:
            features.append(f"holes_detected:{len(circles[0])}")

        # Detect text keywords for features
        full_text = ' '.join(ocr_data['text']).lower()

        feature_keywords = {
            'hole': ['hole', 'drill', 'bore', 'through', 'cbore', 'c/b'],
            'fillet': ['fillet', 'radius', 'rad', 'r='],
            'chamfer': ['chamfer', 'cham', 'c=', 'c.25'],
            'thread': ['thread', 'tap', 'm8', 'm10', 'm6', 'm12', 'pitch'],
            'keyway': ['keyway', 'key seat', 'key', 'slot'],
            'revolve': ['shaft', 'rod', 'cylinder', 'pin', 'axle', 'round bar'],
        }

        # Check for specific shapes
        if 'revolve' not in features:
            # Heuristic: if diameter is dominant dimension, it's likely a shaft
            diams = [d for d in ocr_data.get('dimensions', []) if d['type'] == 'diameter']
            if len(diams) >= 2:
                features.append('revolve')

        for feature_type, keywords in feature_keywords.items():
            if any(kw in full_text for kw in keywords):
                features.append(feature_type)

        return features

    def _extract_metadata(self, ocr_data: Dict[str, List]) -> Dict[str, Any]:
        """
        Extract drawing metadata (part number, material, title block, etc.)
        """
        metadata = {
            "part_number": None,
            "material": None,
            "title": None,
            "scale": None,
        }

        full_text = ' '.join(ocr_data['text'])

        # Part number patterns: PN-12345, Part No: ABC-123
        pn_match = re.search(r'(?:PN|Part\s*No\.?|Part\s*Number)\s*[:=]?\s*([A-Z0-9\-]+)', full_text, re.IGNORECASE)
        if pn_match:
            metadata['part_number'] = pn_match.group(1)

        # Material patterns: MAT: AISI 1045, Material: Steel
        mat_match = re.search(r'(?:MAT(?:ERIAL)?)\s*[:=]?\s*([A-Z0-9\s]+)', full_text, re.IGNORECASE)
        if mat_match:
            metadata['material'] = mat_match.group(1).strip()

        # Scale: 1:1, 1:2, 2:1
        scale_match = re.search(r'(?:SCALE)\s*[:=]?\s*(\d+:\d+)', full_text, re.IGNORECASE)
        if scale_match:
            metadata['scale'] = scale_match.group(1)

        return metadata

    def _calculate_confidence(self, ocr_data: Dict[str, List]) -> float:
        """Calculate overall OCR confidence score"""
        confidences = [c for c in ocr_data['conf'] if c != -1]
        if not confidences:
            return 0.0
        return sum(confidences) / len(confidences) / 100.0

    def generate_part_definition_from_ocr(
        self,
        ocr_result: Dict[str, Any],
        part_name: str = "extracted_part"
    ) -> PartDefinition:
        """
        Convert OCR extraction results into comprehensive PartDefinition.

        Generates stepped shafts with multiple diameters, holes, fillets, and chamfers.
        EXPERIMENTAL - requires manual verification.

        Args:
            ocr_result: Output from extract_from_image()
            part_name: Part identifier

        Returns:
            PartDefinition with comprehensive 3D model features
        """
        from app.schemas.feature_schema import (
            RevolveFeature, RevolveProfile, HoleFeature, FilletFeature, ChamferFeature,
            Material, Point3D
        )

        # Extract dimensions by type
        dimensions = ocr_result['dimensions']
        diameter_dims = sorted([d for d in dimensions if d['type'] == 'diameter'],
                               key=lambda x: x['value'], reverse=True)
        length_dims = sorted([d for d in dimensions if d['type'] == 'dimension'],
                             key=lambda x: x['value'], reverse=True)
        radius_dims = [d for d in dimensions if d['type'] == 'radius']
        features_detected = ' '.join(ocr_result['features'])

        features = []

        # Build comprehensive stepped shaft from multiple diameters
        if diameter_dims and length_dims:
            profile_points = []
            total_length = length_dims[0]['value'] if length_dims else 100.0

            if len(diameter_dims) == 1:
                # Simple cylindrical shaft
                diameter = diameter_dims[0]['value']
                profile_points = [
                    Point3D(x=0, y=0, z=0),
                    Point3D(x=diameter/2, y=0, z=0),
                    Point3D(x=diameter/2, y=0, z=total_length),
                    Point3D(x=0, y=0, z=total_length),
                ]

            elif len(diameter_dims) >= 2:
                # Multi-step shaft (comprehensive model)
                # Distribute diameters along length
                num_steps = min(len(diameter_dims), 4)  # Max 4 steps for complexity
                step_length = total_length / num_steps

                profile_points.append(Point3D(x=0, y=0, z=0))

                current_z = 0
                for i, diam_info in enumerate(diameter_dims[:num_steps]):
                    diameter = diam_info['value']

                    # Add step at current position
                    profile_points.append(Point3D(x=diameter/2, y=0, z=current_z))
                    current_z += step_length
                    profile_points.append(Point3D(x=diameter/2, y=0, z=current_z))

                # Close profile back to axis
                profile_points.append(Point3D(x=0, y=0, z=current_z))

            if profile_points:
                features.append(RevolveFeature(
                    type='revolve',
                    profile=RevolveProfile(
                        points=profile_points,
                        closed=True
                    ),
                    angle=360.0
                ))

        # Add through holes (comprehensive detection)
        if 'hole' in features_detected or 'holes_detected' in features_detected:
            # Find smaller diameters that are likely holes
            main_diameter = diameter_dims[0]['value'] if diameter_dims else 20.0
            hole_candidates = [d for d in diameter_dims[1:] if d['value'] < main_diameter * 0.5]

            # Add holes along the length
            for idx, hole_info in enumerate(hole_candidates[:3]):  # Max 3 holes
                hole_diameter = hole_info['value']
                total_length = length_dims[0]['value'] if length_dims else 100.0

                # Position holes at different locations
                z_position = total_length * (0.3 + idx * 0.2)  # Distribute along length

                features.append(HoleFeature(
                    type='hole',
                    center=Point3D(x=0, y=hole_diameter, z=z_position),
                    diameter=hole_diameter,
                    hole_type='through'
                ))

        # Add fillets from radius dimensions
        if radius_dims:
            for idx, rad_info in enumerate(radius_dims[:2]):  # Max 2 fillets
                radius = rad_info['value']
                features.append(FilletFeature(
                    type='fillet',
                    edges=[],  # Auto-select edges (backend will find sharp edges)
                    radius=radius
                ))

        # Add chamfers if mentioned
        if 'chamfer' in features_detected:
            # Standard chamfer size based on main diameter
            chamfer_distance = 1.0 if not diameter_dims else min(diameter_dims[0]['value'] * 0.05, 2.0)
            features.append(ChamferFeature(
                type='chamfer',
                edges=[],  # Auto-select edges
                distance=chamfer_distance
            ))

        # Extract material
        material = None
        if ocr_result['metadata'].get('material'):
            material = Material(name=ocr_result['metadata']['material'])
        elif 'steel' in features_detected.lower():
            material = Material(name='Steel',
                               properties={'grade': 'AISI 1045', 'yield_strength': 530})
        elif 'aluminum' in features_detected.lower():
            material = Material(name='Aluminum',
                               properties={'grade': '6061-T6', 'yield_strength': 276})

        if not features:
            # Fallback: create simple default cylinder
            features.append(RevolveFeature(
                type='revolve',
                profile=RevolveProfile(
                    points=[
                        Point3D(x=0, y=0, z=0),
                        Point3D(x=10, y=0, z=0),
                        Point3D(x=10, y=0, z=50),
                        Point3D(x=0, y=0, z=50),
                    ],
                    closed=True
                ),
                angle=360.0
            ))

        return PartDefinition(
            name=ocr_result['metadata'].get('part_number') or part_name,
            units='mm',
            material=material,
            features=features,
            author='OCR Extractor v2 - Comprehensive Model (VERIFY MANUALLY)'
        )


def extract_dimensions_from_base64(
    image_base64: str,
    preprocess: bool = True
) -> Dict[str, Any]:
    """
    Extract dimensions from base64-encoded image.

    Args:
        image_base64: Base64-encoded image data (from frontend)
        preprocess: Whether to enhance image

    Returns:
        Extraction results
    """
    if not HAS_VISION:
        return {
            "error": "Vision dependencies not installed",
            "dimensions": [],
            "features": [],
        }

    # Decode base64
    import base64
    import tempfile

    # Remove data URL prefix if present
    if ',' in image_base64:
        image_base64 = image_base64.split(',')[1]

    img_data = base64.b64decode(image_base64)

    # Save to temp file
    with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as f:
        f.write(img_data)
        temp_path = f.name

    try:
        extractor = DrawingOCRExtractor()
        result = extractor.extract_from_image(temp_path, preprocess=preprocess)
        return result
    finally:
        Path(temp_path).unlink(missing_ok=True)
