"""
View Annotator - Visualize detected views with colored bounding boxes

This shows users which views the LLM detected and where they are.
"""
import cv2
import numpy as np
from pathlib import Path
from typing import List, Dict, Any, Tuple


class ViewAnnotator:
    """
    Annotate engineering drawings with detected view bounding boxes.
    """

    # Color scheme for different view types
    VIEW_COLORS = {
        "orthographic_front": (0, 0, 255),      # Red
        "orthographic_top": (255, 0, 0),        # Blue
        "orthographic_side": (0, 255, 255),     # Yellow
        "orthographic": (0, 0, 255),            # Red (default)
        "section": (0, 255, 0),                 # Green
        "detail": (255, 0, 255),                # Magenta
        "isometric": (128, 128, 0),             # Teal
        "auxiliary": (128, 0, 128),             # Purple
        "unknown": (128, 128, 128)              # Gray
    }

    def __init__(self):
        self.font = cv2.FONT_HERSHEY_SIMPLEX
        self.font_scale = 0.7
        self.thickness = 2

    def annotate_views(
        self,
        image_path: str,
        views: List[Dict[str, Any]],
        output_path: str
    ) -> str:
        """
        Draw bounding boxes on image for all detected views.

        Args:
            image_path: Path to original drawing
            views: List of detected views with bbox and type
            output_path: Where to save annotated image

        Returns:
            Path to annotated image
        """
        # Read image
        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image: {image_path}")

        # Draw each view
        for view in views:
            self._draw_view_box(img, view)

        # Save annotated image
        cv2.imwrite(output_path, img)
        return output_path

    def _draw_view_box(self, img: np.ndarray, view: Dict[str, Any]):
        """
        Draw a single view bounding box with label.

        Args:
            img: Image to draw on (modified in-place)
            view: View dict with id, type, bbox, confidence
        """
        # Extract bbox
        if isinstance(view.get("bbox"), list):
            x, y, w, h = view["bbox"]
        else:
            bbox_dict = view.get("bbox", {})
            x = bbox_dict.get("x", 0)
            y = bbox_dict.get("y", 0)
            w = bbox_dict.get("width", 0)
            h = bbox_dict.get("height", 0)

        # Get color for this view type
        view_type = view.get("type", "unknown")
        color = self.VIEW_COLORS.get(view_type, self.VIEW_COLORS["unknown"])

        # Draw rectangle
        cv2.rectangle(img, (x, y), (x + w, y + h), color, self.thickness)

        # Prepare label text
        view_id = view.get("id", "unknown")
        confidence = view.get("confidence", 0.0)
        label = view.get("label")

        # Create label text
        if label:
            text = f"{label} ({confidence*100:.0f}%)"
        else:
            text = f"{view_id} ({confidence*100:.0f}%)"

        # Draw label background
        (text_width, text_height), baseline = cv2.getTextSize(
            text, self.font, self.font_scale, self.thickness
        )

        # Label position (above bbox)
        label_y = y - 10 if y > 30 else y + h + 30

        cv2.rectangle(
            img,
            (x, label_y - text_height - 5),
            (x + text_width + 10, label_y + baseline),
            color,
            -1  # Filled
        )

        # Draw label text
        cv2.putText(
            img,
            text,
            (x + 5, label_y - 5),
            self.font,
            self.font_scale,
            (255, 255, 255),  # White text
            self.thickness
        )

    def create_multi_view_visualization(
        self,
        image_path: str,
        views: List[Dict[str, Any]],
        output_dir: str
    ) -> Dict[str, str]:
        """
        Create multiple visualizations:
        1. Full annotated image
        2. Individual cropped views
        3. Thumbnails of cropped views

        Args:
            image_path: Path to original drawing
            views: List of detected views
            output_dir: Directory to save outputs

        Returns:
            Dict with paths to all generated images
        """
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)

        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image: {image_path}")

        results = {}

        # 1. Full annotated image
        annotated_path = output_path / "views_annotated.png"
        self.annotate_views(image_path, views, str(annotated_path))
        results["annotated_full"] = str(annotated_path)

        # 2. Individual cropped views
        crops = {}
        thumbnails = {}

        for view in views:
            view_id = view.get("id", "unknown")

            # Extract bbox
            if isinstance(view.get("bbox"), list):
                x, y, w, h = view["bbox"]
            else:
                bbox_dict = view.get("bbox", {})
                x = bbox_dict.get("x", 0)
                y = bbox_dict.get("y", 0)
                w = bbox_dict.get("width", 0)
                h = bbox_dict.get("height", 0)

            # Crop view
            cropped = img[y:y+h, x:x+w]

            # Save full crop
            crop_path = output_path / f"crop_{view_id}.png"
            cv2.imwrite(str(crop_path), cropped)
            crops[view_id] = str(crop_path)

            # Create thumbnail (max 300px width)
            thumbnail = self._create_thumbnail(cropped, max_width=300)
            thumb_path = output_path / f"thumb_{view_id}.png"
            cv2.imwrite(str(thumb_path), thumbnail)
            thumbnails[view_id] = str(thumb_path)

        results["crops"] = crops
        results["thumbnails"] = thumbnails

        return results

    def _create_thumbnail(self, img: np.ndarray, max_width: int = 300) -> np.ndarray:
        """
        Create thumbnail of image.

        Args:
            img: Input image
            max_width: Maximum width of thumbnail

        Returns:
            Resized image
        """
        h, w = img.shape[:2]

        if w <= max_width:
            return img

        scale = max_width / w
        new_h = int(h * scale)

        return cv2.resize(img, (max_width, new_h), interpolation=cv2.INTER_AREA)

    def create_legend(
        self,
        views: List[Dict[str, Any]],
        output_path: str,
        width: int = 400,
        height: int = 300
    ) -> str:
        """
        Create a color legend showing view types.

        Args:
            views: List of detected views
            output_path: Where to save legend
            width: Legend width
            height: Legend height

        Returns:
            Path to legend image
        """
        # Create blank image
        legend = np.ones((height, width, 3), dtype=np.uint8) * 255

        # Get unique view types
        view_types = list(set(v.get("type", "unknown") for v in views))

        # Draw legend entries
        y_offset = 30
        line_height = 40

        cv2.putText(
            legend, "View Legend:", (20, y_offset),
            self.font, 0.8, (0, 0, 0), 2
        )
        y_offset += line_height

        for view_type in view_types:
            color = self.VIEW_COLORS.get(view_type, self.VIEW_COLORS["unknown"])

            # Draw colored box
            cv2.rectangle(
                legend,
                (20, y_offset - 15),
                (50, y_offset + 5),
                color,
                -1
            )

            # Draw label
            cv2.putText(
                legend,
                view_type.replace("_", " ").title(),
                (60, y_offset),
                self.font,
                0.6,
                (0, 0, 0),
                1
            )

            y_offset += line_height

        cv2.imwrite(output_path, legend)
        return output_path


def draw_bboxes_on_image(
    image_path: str,
    bboxes: List[Tuple[int, int, int, int]],
    output_path: str,
    color: Tuple[int, int, int] = (0, 255, 0)
) -> str:
    """
    Simple helper to draw bounding boxes on an image.

    Args:
        image_path: Input image path
        bboxes: List of (x, y, w, h) tuples
        output_path: Output image path
        color: Box color (BGR)

    Returns:
        Path to annotated image
    """
    img = cv2.imread(image_path)

    for (x, y, w, h) in bboxes:
        cv2.rectangle(img, (x, y), (x + w, y + h), color, 2)

    cv2.imwrite(output_path, img)
    return output_path
