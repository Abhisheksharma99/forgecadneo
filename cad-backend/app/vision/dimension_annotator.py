"""
Dimension Annotator - Visualize extracted dimensions on drawings

This overlays extracted dimensions on the cropped views so users can verify
that OCR correctly identified all measurements.
"""
import cv2
import numpy as np
from pathlib import Path
from typing import List, Dict, Any, Tuple


class DimensionAnnotator:
    """
    Annotate engineering drawings with extracted dimensions.

    Color coding:
    - Red: Diameters (Ø)
    - Blue: Radii (R)
    - Green: Linear dimensions
    - Yellow: Angular dimensions
    - Magenta: Chamfers
    - Cyan: Threads
    """

    DIMENSION_COLORS = {
        "diameter": (0, 0, 255),      # Red
        "radius": (255, 0, 0),         # Blue
        "linear": (0, 255, 0),         # Green
        "angular": (0, 255, 255),      # Yellow
        "chamfer": (255, 0, 255),      # Magenta
        "thread": (255, 255, 0),       # Cyan
        "unknown": (128, 128, 128)     # Gray
    }

    def __init__(self):
        self.font = cv2.FONT_HERSHEY_SIMPLEX
        self.font_scale = 0.6
        self.thickness = 2

    def annotate_dimensions(
        self,
        image_path: str,
        dimensions: List[Dict[str, Any]],
        output_path: str
    ) -> str:
        """
        Overlay extracted dimensions on image.

        Args:
            image_path: Path to cropped view image
            dimensions: List of extracted dimensions
            output_path: Where to save annotated image

        Returns:
            Path to annotated image
        """
        # Read image
        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image: {image_path}")

        # Create overlay for transparency effect
        overlay = img.copy()

        # Draw each dimension
        for idx, dim in enumerate(dimensions):
            self._draw_dimension_annotation(overlay, dim, idx)

        # Blend overlay with original for semi-transparency
        alpha = 0.7
        img = cv2.addWeighted(overlay, alpha, img, 1 - alpha, 0)

        # Save annotated image
        cv2.imwrite(output_path, img)
        return output_path

    def _draw_dimension_annotation(
        self,
        img: np.ndarray,
        dimension: Dict[str, Any],
        index: int
    ):
        """
        Draw a single dimension annotation.

        Args:
            img: Image to draw on (modified in-place)
            dimension: Dimension dict with type, value, symbol
            index: Dimension index (for positioning if no bbox)
        """
        dim_type = dimension.get("type", "unknown")
        value = dimension.get("value", 0)
        symbol = dimension.get("symbol", "")
        confidence = dimension.get("confidence", 0.0)

        # Get color for this dimension type
        color = self.DIMENSION_COLORS.get(dim_type, self.DIMENSION_COLORS["unknown"])

        # Try to get bounding box from OCR (if available)
        bbox = dimension.get("bbox")

        if bbox and len(bbox) == 4:
            # We have OCR bounding box - draw it on image
            x, y, w, h = bbox

            # Draw box around dimension
            cv2.rectangle(img, (x, y), (x + w, y + h), color, 2)
        else:
            # No bbox available - skip visual annotation on image
            # (dimensions are still shown in the dimension list image)
            return

        # Create dimension label
        if symbol:
            label = f"{symbol}{value}"
        else:
            label = f"{value}"

        # Add tolerance if present
        tol_upper = dimension.get("tolerance_upper")
        tol_lower = dimension.get("tolerance_lower")

        if tol_upper is not None and tol_lower is not None:
            label += f" +{tol_upper}/{tol_lower}"
        elif tol_upper is not None:
            label += f" +{tol_upper}"

        # Draw label above box
        label_y = y - 5 if y > 20 else y + h + 20

        cv2.putText(
            img,
            label,
            (x, label_y),
            self.font,
            self.font_scale,
            color,
            self.thickness
        )

        # Draw confidence score (smaller, below box)
        if confidence > 0:
            conf_text = f"{confidence*100:.0f}%"
            cv2.putText(
                img,
                conf_text,
                (x, y + h + 15),
                self.font,
                0.4,
                color,
                1
            )

    def create_dimension_legend(
        self,
        dimensions: List[Dict[str, Any]],
        output_path: str
    ) -> str:
        """
        Create a legend showing dimension types and colors.

        Args:
            dimensions: List of extracted dimensions
            output_path: Where to save legend

        Returns:
            Path to legend image
        """
        # Create blank image
        legend_height = 300
        legend_width = 350
        legend = np.ones((legend_height, legend_width, 3), dtype=np.uint8) * 255

        # Title
        cv2.putText(
            legend, "Dimension Legend:", (20, 30),
            self.font, 0.7, (0, 0, 0), 2
        )

        # Get unique dimension types
        dim_types = list(set(d.get("type", "unknown") for d in dimensions))

        y_offset = 60
        line_height = 35

        for dim_type in dim_types:
            color = self.DIMENSION_COLORS.get(dim_type, self.DIMENSION_COLORS["unknown"])

            # Draw colored box
            cv2.rectangle(
                legend,
                (20, y_offset - 12),
                (40, y_offset + 8),
                color,
                -1
            )

            # Draw type name
            type_name = dim_type.replace("_", " ").title()
            cv2.putText(
                legend,
                type_name,
                (50, y_offset + 5),
                self.font,
                0.6,
                (0, 0, 0),
                1
            )

            # Draw example
            example = self._get_dimension_example(dim_type)
            cv2.putText(
                legend,
                f"e.g. {example}",
                (200, y_offset + 5),
                self.font,
                0.5,
                (100, 100, 100),
                1
            )

            y_offset += line_height

        cv2.imwrite(output_path, legend)
        return output_path

    def _get_dimension_example(self, dim_type: str) -> str:
        """Get example notation for dimension type"""
        examples = {
            "diameter": "Ø50",
            "radius": "R25",
            "linear": "100",
            "angular": "45°",
            "chamfer": "2x45°",
            "thread": "M20x2.5"
        }
        return examples.get(dim_type, "?")

    def create_comparison_view(
        self,
        original_path: str,
        annotated_path: str,
        output_path: str
    ) -> str:
        """
        Create side-by-side comparison: original vs annotated.

        Args:
            original_path: Path to original cropped view
            annotated_path: Path to annotated view
            output_path: Where to save comparison

        Returns:
            Path to comparison image
        """
        original = cv2.imread(original_path)
        annotated = cv2.imread(annotated_path)

        # Resize if needed to match heights
        h1, w1 = original.shape[:2]
        h2, w2 = annotated.shape[:2]

        if h1 != h2:
            scale = h1 / h2
            annotated = cv2.resize(annotated, (int(w2 * scale), h1))
            w2 = int(w2 * scale)

        # Create side-by-side
        comparison = np.hstack([original, annotated])

        # Add labels
        cv2.putText(
            comparison, "Original", (10, 30),
            self.font, 0.8, (0, 255, 0), 2
        )
        cv2.putText(
            comparison, "Dimensions Extracted", (w1 + 10, 30),
            self.font, 0.8, (0, 255, 0), 2
        )

        cv2.imwrite(output_path, comparison)
        return output_path

    def create_full_annotation_report(
        self,
        image_path: str,
        dimensions: List[Dict[str, Any]],
        output_dir: str,
        view_id: str = "view"
    ) -> Dict[str, str]:
        """
        Create complete annotation package:
        1. Annotated image
        2. Legend
        3. Comparison view
        4. Dimension list image

        Args:
            image_path: Path to cropped view
            dimensions: Extracted dimensions
            output_dir: Directory for outputs
            view_id: View identifier

        Returns:
            Dict with paths to all generated images
        """
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)

        results = {}

        # 1. Annotated image
        annotated_path = output_path / f"{view_id}_annotated.png"
        self.annotate_dimensions(image_path, dimensions, str(annotated_path))
        results["annotated"] = str(annotated_path)

        # 2. Legend
        legend_path = output_path / f"{view_id}_legend.png"
        self.create_dimension_legend(dimensions, str(legend_path))
        results["legend"] = str(legend_path)

        # 3. Comparison
        comparison_path = output_path / f"{view_id}_comparison.png"
        self.create_comparison_view(
            image_path,
            str(annotated_path),
            str(comparison_path)
        )
        results["comparison"] = str(comparison_path)

        # 4. Dimension list as image
        list_path = output_path / f"{view_id}_dimension_list.png"
        self._create_dimension_list_image(dimensions, str(list_path))
        results["dimension_list"] = str(list_path)

        return results

    def _create_dimension_list_image(
        self,
        dimensions: List[Dict[str, Any]],
        output_path: str
    ):
        """
        Create an image with a table of all dimensions.

        Args:
            dimensions: List of dimensions
            output_path: Where to save image
        """
        # Calculate image size
        height = 100 + len(dimensions) * 30
        width = 600
        img = np.ones((height, width, 3), dtype=np.uint8) * 255

        # Title
        cv2.putText(
            img, "Extracted Dimensions:", (20, 40),
            self.font, 0.8, (0, 0, 0), 2
        )

        # Header
        header_y = 80
        cv2.putText(img, "Type", (20, header_y), self.font, 0.6, (0, 0, 0), 1)
        cv2.putText(img, "Value", (150, header_y), self.font, 0.6, (0, 0, 0), 1)
        cv2.putText(img, "Symbol", (250, header_y), self.font, 0.6, (0, 0, 0), 1)
        cv2.putText(img, "Tolerance", (350, header_y), self.font, 0.6, (0, 0, 0), 1)
        cv2.putText(img, "Conf", (500, header_y), self.font, 0.6, (0, 0, 0), 1)

        # Draw line
        cv2.line(img, (20, header_y + 10), (width - 20, header_y + 10), (0, 0, 0), 1)

        # Dimensions
        y_offset = header_y + 40
        for dim in dimensions:
            dim_type = dim.get("type", "?")
            value = str(dim.get("value", "?"))
            symbol = dim.get("symbol", "-")
            confidence = f"{dim.get('confidence', 0)*100:.0f}%"

            # Tolerance
            tol_upper = dim.get("tolerance_upper")
            tol_lower = dim.get("tolerance_lower")
            if tol_upper and tol_lower:
                tolerance = f"+{tol_upper}/{tol_lower}"
            else:
                tolerance = "-"

            # Get color
            color = self.DIMENSION_COLORS.get(dim_type, (0, 0, 0))

            # Draw row
            cv2.putText(img, dim_type, (20, y_offset), self.font, 0.5, color, 1)
            cv2.putText(img, value, (150, y_offset), self.font, 0.5, (0, 0, 0), 1)
            cv2.putText(img, symbol, (250, y_offset), self.font, 0.5, (0, 0, 0), 1)
            cv2.putText(img, tolerance, (350, y_offset), self.font, 0.5, (0, 0, 0), 1)
            cv2.putText(img, confidence, (500, y_offset), self.font, 0.5, (0, 0, 0), 1)

            y_offset += 30

        cv2.imwrite(output_path, img)
