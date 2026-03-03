"""
Sketch Extractor - Converts 2D view images into vector sketches.

Enhanced version with:
- Better edge detection with noise filtering
- Intelligent contour simplification
- Line deduplication and merging
- Circle detection improvements
- No duplicate outputs (contours only, no separate Hough lines)
"""
import cv2
import numpy as np
from pathlib import Path
from typing import List, Tuple, Optional, Dict, Any
import base64
from PIL import Image
import io
from dataclasses import dataclass

from app.schemas.sketch_schema import (
    Sketch,
    SketchEntity,
    LineEntity,
    ArcEntity,
    CircleEntity,
    Point2D,
    SketchConstraint,
    ConstraintType,
    SketchPlane,
    ViewType,
    SketchExtractionResult,
    DetectedProfile,
    ProfileType,
    SketchAnalysis,
)


@dataclass
class ExtractionConfig:
    """Configuration for sketch extraction parameters"""
    # Edge detection
    canny_low: int = 30
    canny_high: int = 100

    # Contour filtering - RELAXED for better detection
    min_contour_area: int = 100  # Reduced from 500 - detect smaller features
    min_contour_perimeter: int = 40  # Reduced from 100 - detect smaller contours
    contour_approx_epsilon: float = 0.008  # Reduced from 0.015 - more detail preserved

    # Line filtering - RELAXED for better line detection
    min_line_length: float = 8.0  # Reduced from 20.0 - detect shorter lines
    line_merge_distance: float = 8.0  # Reduced from 10.0
    line_angle_tolerance: float = 5.0  # Degrees tolerance for parallel lines

    # Hough line detection parameters (NEW)
    hough_threshold: int = 50  # Votes needed to detect line
    hough_min_line_length: int = 30  # Minimum line length for Hough
    hough_max_line_gap: int = 10  # Max gap to connect line segments

    # Circle detection
    circle_dp: float = 1.2
    circle_min_dist: int = 30  # Reduced from 50
    circle_param1: int = 50
    circle_param2: int = 30  # Reduced from 40 - detect more circles
    min_circle_radius: int = 8  # Reduced from 15
    max_circle_radius: int = 500

    # Deduplication
    point_tolerance: float = 6.0  # Reduced from 8.0 for more precision


class SketchExtractor:
    """
    Extracts 2D vector sketches from engineering drawing views.

    Improvements:
    - Uses contour-based extraction only (no duplicate Hough lines)
    - Better noise filtering
    - Line deduplication and merging
    - More precise circle detection
    """

    def __init__(self, openai_client=None, config: Optional[ExtractionConfig] = None):
        """
        Args:
            openai_client: Optional OpenAI client for AI-assisted analysis
            config: Extraction configuration parameters
        """
        self.openai_client = openai_client
        self.config = config or ExtractionConfig()

    def extract_from_view(
        self,
        image_path: str,
        view_id: str,
        view_type: ViewType = ViewType.FRONT
    ) -> SketchExtractionResult:
        """
        Extract 2D sketches from a cropped view image.

        Uses a single unified approach:
        1. Preprocess image (denoise, enhance)
        2. Detect contours (closed profiles)
        3. Detect circles separately
        4. Merge and deduplicate
        5. Infer constraints
        """
        # Load image
        img = cv2.imread(image_path)
        if img is None:
            return SketchExtractionResult(
                view_id=view_id,
                sketches=[],
                success=False,
                warnings=[f"Could not load image: {image_path}"]
            )

        height, width = img.shape[:2]
        warnings = []

        try:
            # 1. Preprocess image
            preprocessed = self._preprocess_image(img)

            # 2. Detect closed contours (main geometry)
            contour_entities, closed_profiles = self._detect_contours_enhanced(preprocessed)

            # 3. Detect circles (holes, arcs)
            circles = self._detect_circles_enhanced(preprocessed)

            # 4. Detect straight lines using Hough transform (NEW)
            hough_lines = self._detect_hough_lines(preprocessed)

            # 5. Merge all entities
            all_entities = contour_entities + circles + hough_lines

            # 6. Deduplicate entities
            all_entities = self._deduplicate_entities(all_entities)

            # 7. Infer constraints
            constraints = self._infer_constraints(all_entities)

            # Create sketch
            sketch = Sketch(
                sketch_id=f"sketch_{view_id}",
                view=view_type,
                plane=SketchPlane.XY,
                entities=all_entities,
                constraints=constraints,
                dimensions=[],
                closed_profiles=closed_profiles,
                confidence=0.85 if len(all_entities) > 0 else 0.3,
                warnings=warnings
            )

            # Generate overlay image
            overlay_base64 = self._generate_overlay(img, all_entities, closed_profiles)

            return SketchExtractionResult(
                view_id=view_id,
                sketches=[sketch],
                image_overlay_base64=overlay_base64,
                success=True,
                warnings=warnings
            )

        except Exception as e:
            import traceback
            traceback.print_exc()
            return SketchExtractionResult(
                view_id=view_id,
                sketches=[],
                success=False,
                warnings=[f"Sketch extraction failed: {str(e)}"]
            )

    def _preprocess_image(self, img: np.ndarray) -> np.ndarray:
        """
        Preprocess image for better edge detection.

        Steps:
        1. Convert to grayscale
        2. Apply Gaussian blur (reduce noise)
        3. Apply CLAHE for contrast enhancement
        4. Apply bilateral filter (edge-preserving smoothing)
        """
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        # Gaussian blur to reduce noise
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)

        # CLAHE for contrast enhancement
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(blurred)

        # Bilateral filter - preserves edges while smoothing
        filtered = cv2.bilateralFilter(enhanced, 9, 75, 75)

        return filtered

    def _detect_contours_enhanced(self, gray: np.ndarray) -> Tuple[List[SketchEntity], List[List[str]]]:
        """
        Enhanced contour detection with better filtering.

        Returns:
            (entities, closed_profiles) - Only significant contours
        """
        entities = []
        closed_profiles = []

        height, width = gray.shape
        image_area = height * width

        # Adaptive edge detection based on image characteristics
        median_val = np.median(gray)
        low_threshold = int(max(0, (1.0 - 0.33) * median_val))
        high_threshold = int(min(255, (1.0 + 0.33) * median_val))

        edges = cv2.Canny(gray, low_threshold, high_threshold, apertureSize=3)

        # Morphological operations to clean up edges
        kernel = np.ones((2, 2), np.uint8)
        edges = cv2.dilate(edges, kernel, iterations=1)
        edges = cv2.erode(edges, kernel, iterations=1)

        # Find contours with hierarchy
        contours, hierarchy = cv2.findContours(edges, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)

        if hierarchy is None or len(contours) == 0:
            return entities, closed_profiles

        # Filter and process contours
        significant_contours = []

        for i, contour in enumerate(contours):
            area = cv2.contourArea(contour)
            perimeter = cv2.arcLength(contour, True)

            # Filter by minimum area and perimeter
            if area < self.config.min_contour_area:
                continue
            if perimeter < self.config.min_contour_perimeter:
                continue

            # Filter out contours that are too large (likely image border)
            if area > 0.9 * image_area:
                continue

            # Check for valid shape (not too thin/elongated)
            if area > 0:
                compactness = (perimeter * perimeter) / (4 * np.pi * area)
                # Very elongated shapes have high compactness
                if compactness > 50:  # Skip very thin elongated shapes
                    continue

            significant_contours.append((i, contour, area, hierarchy[0][i]))

        # Sort by area (largest first - outer contours first)
        significant_contours.sort(key=lambda x: x[2], reverse=True)

        # Process top contours (increased limit for complex drawings)
        max_contours = min(25, len(significant_contours))

        for idx, (i, contour, area, hier) in enumerate(significant_contours[:max_contours]):
            # Approximate contour to polygon with adaptive epsilon
            epsilon = self.config.contour_approx_epsilon * cv2.arcLength(contour, True)
            approx = cv2.approxPolyDP(contour, epsilon, True)

            # Skip if too few points after approximation
            if len(approx) < 3:
                continue

            profile_entity_ids = []

            # Convert polygon to line segments
            for j in range(len(approx)):
                p1 = approx[j][0]
                p2 = approx[(j + 1) % len(approx)][0]

                # Calculate line length
                line_length = np.sqrt((p2[0] - p1[0])**2 + (p2[1] - p1[1])**2)

                # Skip very short lines (noise)
                if line_length < self.config.min_line_length:
                    continue

                entity_id = f"line_p{idx}_{j}"
                line = LineEntity(
                    id=entity_id,
                    start=Point2D(x=float(p1[0]), y=float(p1[1])),
                    end=Point2D(x=float(p2[0]), y=float(p2[1]))
                )
                entities.append(line)
                profile_entity_ids.append(entity_id)

            if len(profile_entity_ids) >= 3:  # Need at least 3 lines for a closed profile
                closed_profiles.append(profile_entity_ids)

        return entities, closed_profiles

    def _detect_circles_enhanced(self, gray: np.ndarray) -> List[SketchEntity]:
        """
        Enhanced circle detection with better filtering.
        """
        entities = []
        height, width = gray.shape

        # Apply additional blur for circle detection
        blurred = cv2.GaussianBlur(gray, (9, 9), 2)

        circles = cv2.HoughCircles(
            blurred,
            cv2.HOUGH_GRADIENT,
            dp=self.config.circle_dp,
            minDist=self.config.circle_min_dist,
            param1=self.config.circle_param1,
            param2=self.config.circle_param2,
            minRadius=self.config.min_circle_radius,
            maxRadius=self.config.max_circle_radius
        )

        if circles is not None:
            circles = np.round(circles[0, :]).astype("int")

            # Filter circles
            valid_circles = []
            for (x, y, r) in circles:
                # Check if circle is within image bounds
                if x - r < 0 or x + r > width or y - r < 0 or y + r > height:
                    continue

                # Check if circle is not too large
                if r > min(width, height) * 0.45:
                    continue

                valid_circles.append((x, y, r))

            # Remove duplicate circles (same center, similar radius)
            unique_circles = self._deduplicate_circles(valid_circles)

            for i, (x, y, r) in enumerate(unique_circles):
                entity_id = f"circle_{i}"
                circle = CircleEntity(
                    id=entity_id,
                    center=Point2D(x=float(x), y=float(y)),
                    radius=float(r)
                )
                entities.append(circle)

        return entities

    def _detect_hough_lines(self, gray: np.ndarray) -> List[SketchEntity]:
        """
        Detect straight lines using Probabilistic Hough Transform.

        This is a fallback to catch lines that contour detection might miss,
        especially for engineering drawings with clear straight edges.
        """
        entities = []
        height, width = gray.shape

        # Edge detection
        edges = cv2.Canny(gray, self.config.canny_low, self.config.canny_high, apertureSize=3)

        # Probabilistic Hough Line Transform
        lines = cv2.HoughLinesP(
            edges,
            rho=1,
            theta=np.pi / 180,
            threshold=self.config.hough_threshold,
            minLineLength=self.config.hough_min_line_length,
            maxLineGap=self.config.hough_max_line_gap
        )

        if lines is not None:
            print(f"[SketchExtractor] Hough detected {len(lines)} raw lines")

            for i, line in enumerate(lines):
                x1, y1, x2, y2 = line[0]

                # Skip lines at image borders (likely artifacts)
                margin = 5
                if (x1 < margin or x1 > width - margin or
                    x2 < margin or x2 > width - margin or
                    y1 < margin or y1 > height - margin or
                    y2 < margin or y2 > height - margin):
                    continue

                # Calculate line length
                length = np.sqrt((x2 - x1)**2 + (y2 - y1)**2)
                if length < self.config.min_line_length:
                    continue

                entity_id = f"hough_line_{i}"
                line_entity = LineEntity(
                    id=entity_id,
                    start=Point2D(x=float(x1), y=float(y1)),
                    end=Point2D(x=float(x2), y=float(y2))
                )
                entities.append(line_entity)

        print(f"[SketchExtractor] Hough kept {len(entities)} lines after filtering")
        return entities

    def _deduplicate_circles(self, circles: List[Tuple[int, int, int]]) -> List[Tuple[int, int, int]]:
        """Remove duplicate circles with similar centers and radii"""
        if not circles:
            return []

        unique = []
        tolerance = self.config.point_tolerance

        for (x, y, r) in circles:
            is_duplicate = False
            for (ux, uy, ur) in unique:
                center_dist = np.sqrt((x - ux)**2 + (y - uy)**2)
                radius_diff = abs(r - ur)
                if center_dist < tolerance and radius_diff < tolerance:
                    is_duplicate = True
                    break
            if not is_duplicate:
                unique.append((x, y, r))

        return unique

    def _deduplicate_entities(self, entities: List[SketchEntity]) -> List[SketchEntity]:
        """
        Remove duplicate entities (lines with same endpoints, overlapping lines).
        """
        if not entities:
            return []

        unique_entities = []
        tolerance = self.config.point_tolerance

        for entity in entities:
            is_duplicate = False

            if isinstance(entity, LineEntity):
                for existing in unique_entities:
                    if isinstance(existing, LineEntity):
                        # Check if endpoints match (in either direction)
                        if self._lines_are_same(entity, existing, tolerance):
                            is_duplicate = True
                            break
                        # Check if lines overlap significantly
                        if self._lines_overlap(entity, existing, tolerance):
                            is_duplicate = True
                            break

            elif isinstance(entity, CircleEntity):
                for existing in unique_entities:
                    if isinstance(existing, CircleEntity):
                        center_dist = np.sqrt(
                            (entity.center.x - existing.center.x)**2 +
                            (entity.center.y - existing.center.y)**2
                        )
                        radius_diff = abs(entity.radius - existing.radius)
                        if center_dist < tolerance and radius_diff < tolerance:
                            is_duplicate = True
                            break

            if not is_duplicate:
                unique_entities.append(entity)

        return unique_entities

    def _lines_are_same(self, line1: LineEntity, line2: LineEntity, tolerance: float) -> bool:
        """Check if two lines have the same endpoints"""
        # Forward match
        d1 = np.sqrt((line1.start.x - line2.start.x)**2 + (line1.start.y - line2.start.y)**2)
        d2 = np.sqrt((line1.end.x - line2.end.x)**2 + (line1.end.y - line2.end.y)**2)
        if d1 < tolerance and d2 < tolerance:
            return True

        # Reverse match
        d3 = np.sqrt((line1.start.x - line2.end.x)**2 + (line1.start.y - line2.end.y)**2)
        d4 = np.sqrt((line1.end.x - line2.start.x)**2 + (line1.end.y - line2.start.y)**2)
        if d3 < tolerance and d4 < tolerance:
            return True

        return False

    def _lines_overlap(self, line1: LineEntity, line2: LineEntity, tolerance: float) -> bool:
        """Check if two lines overlap significantly (parallel and close)"""
        # Calculate line vectors
        v1 = (line1.end.x - line1.start.x, line1.end.y - line1.start.y)
        v2 = (line2.end.x - line2.start.x, line2.end.y - line2.start.y)

        len1 = np.sqrt(v1[0]**2 + v1[1]**2)
        len2 = np.sqrt(v2[0]**2 + v2[1]**2)

        if len1 < 1 or len2 < 1:
            return False

        # Normalize
        v1 = (v1[0]/len1, v1[1]/len1)
        v2 = (v2[0]/len2, v2[1]/len2)

        # Check if parallel (dot product close to 1 or -1)
        dot = abs(v1[0]*v2[0] + v1[1]*v2[1])
        if dot < 0.95:  # Not parallel
            return False

        # Check if close - distance from line1 midpoint to line2
        mid1 = ((line1.start.x + line1.end.x)/2, (line1.start.y + line1.end.y)/2)

        # Point-to-line distance
        dist = self._point_to_line_distance(mid1, line2)

        return dist < tolerance * 2

    def _point_to_line_distance(self, point: Tuple[float, float], line: LineEntity) -> float:
        """Calculate distance from point to line segment"""
        px, py = point
        x1, y1 = line.start.x, line.start.y
        x2, y2 = line.end.x, line.end.y

        # Line segment length squared
        l2 = (x2-x1)**2 + (y2-y1)**2
        if l2 == 0:
            return np.sqrt((px-x1)**2 + (py-y1)**2)

        # Project point onto line
        t = max(0, min(1, ((px-x1)*(x2-x1) + (py-y1)*(y2-y1)) / l2))

        proj_x = x1 + t * (x2-x1)
        proj_y = y1 + t * (y2-y1)

        return np.sqrt((px-proj_x)**2 + (py-proj_y)**2)

    def _infer_constraints(self, entities: List[SketchEntity]) -> List[SketchConstraint]:
        """Infer geometric constraints from entity relationships."""
        constraints = []
        angle_tolerance = self.config.line_angle_tolerance

        # Check for horizontal/vertical lines
        for entity in entities:
            if isinstance(entity, LineEntity):
                dx = entity.end.x - entity.start.x
                dy = entity.end.y - entity.start.y
                length = np.sqrt(dx*dx + dy*dy)

                if length < 5:
                    continue

                # Calculate angle in degrees
                angle = np.degrees(np.arctan2(abs(dy), abs(dx)))

                # Horizontal line (angle close to 0)
                if angle < angle_tolerance:
                    constraints.append(
                        SketchConstraint(
                            type=ConstraintType.HORIZONTAL,
                            entities=[entity.id]
                        )
                    )
                # Vertical line (angle close to 90)
                elif angle > (90 - angle_tolerance):
                    constraints.append(
                        SketchConstraint(
                            type=ConstraintType.VERTICAL,
                            entities=[entity.id]
                        )
                    )

        # Check for concentric circles
        circles = [e for e in entities if isinstance(e, CircleEntity)]
        tolerance = self.config.point_tolerance

        for i, c1 in enumerate(circles):
            for c2 in circles[i + 1:]:
                dist = np.sqrt((c1.center.x - c2.center.x)**2 + (c1.center.y - c2.center.y)**2)
                if dist < tolerance:
                    constraints.append(
                        SketchConstraint(
                            type=ConstraintType.CONCENTRIC,
                            entities=[c1.id, c2.id]
                        )
                    )

        return constraints

    def _generate_overlay(
        self,
        img: np.ndarray,
        entities: List[SketchEntity],
        closed_profiles: List[List[str]]
    ) -> str:
        """Generate overlay image showing detected sketch entities."""
        overlay = img.copy()

        # Define colors
        LINE_COLOR = (0, 200, 0)  # Green for lines
        CIRCLE_COLOR = (200, 0, 0)  # Blue for circles
        PROFILE_COLORS = [
            (255, 100, 100),  # Light blue
            (100, 255, 100),  # Light green
            (100, 100, 255),  # Light red
            (255, 255, 100),  # Cyan
            (255, 100, 255),  # Magenta
        ]

        # Draw closed profiles with distinct colors
        for i, profile in enumerate(closed_profiles):
            color = PROFILE_COLORS[i % len(PROFILE_COLORS)]
            for entity_id in profile:
                entity = next((e for e in entities if e.id == entity_id), None)
                if entity and isinstance(entity, LineEntity):
                    cv2.line(
                        overlay,
                        (int(entity.start.x), int(entity.start.y)),
                        (int(entity.end.x), int(entity.end.y)),
                        color,
                        3
                    )
                    # Draw endpoints
                    cv2.circle(overlay, (int(entity.start.x), int(entity.start.y)), 4, (0, 0, 255), -1)
                    cv2.circle(overlay, (int(entity.end.x), int(entity.end.y)), 4, (0, 0, 255), -1)

        # Draw standalone lines (not in profiles)
        profile_entity_ids = set()
        for profile in closed_profiles:
            profile_entity_ids.update(profile)

        HOUGH_LINE_COLOR = (0, 255, 255)  # Yellow for Hough lines

        for entity in entities:
            if isinstance(entity, LineEntity) and entity.id not in profile_entity_ids:
                # Use different color for Hough-detected lines
                color = HOUGH_LINE_COLOR if entity.id.startswith("hough_") else LINE_COLOR
                cv2.line(
                    overlay,
                    (int(entity.start.x), int(entity.start.y)),
                    (int(entity.end.x), int(entity.end.y)),
                    color,
                    2
                )
                # Draw endpoints for all standalone lines
                cv2.circle(overlay, (int(entity.start.x), int(entity.start.y)), 3, (255, 0, 0), -1)
                cv2.circle(overlay, (int(entity.end.x), int(entity.end.y)), 3, (255, 0, 0), -1)
            elif isinstance(entity, CircleEntity):
                cv2.circle(
                    overlay,
                    (int(entity.center.x), int(entity.center.y)),
                    int(entity.radius),
                    CIRCLE_COLOR,
                    2
                )
                # Mark center
                cv2.circle(
                    overlay,
                    (int(entity.center.x), int(entity.center.y)),
                    3,
                    (0, 0, 255),
                    -1
                )

        # Add legend
        legend_y = 30
        cv2.putText(overlay, f"Profiles: {len(closed_profiles)}", (10, legend_y),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        circles_count = sum(1 for e in entities if isinstance(e, CircleEntity))
        cv2.putText(overlay, f"Circles: {circles_count}", (10, legend_y + 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        lines_count = sum(1 for e in entities if isinstance(e, LineEntity))
        cv2.putText(overlay, f"Lines: {lines_count}", (10, legend_y + 50),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

        # Convert to base64
        _, buffer = cv2.imencode('.png', overlay)
        img_base64 = base64.b64encode(buffer).decode('utf-8')

        return img_base64

    def analyze_sketch(self, sketch: Sketch) -> SketchAnalysis:
        """Analyze sketch to detect profiles, holes, bosses, etc."""
        detected_profiles = []

        for i, profile_entity_ids in enumerate(sketch.closed_profiles):
            profile_entities = [e for e in sketch.entities if e.id in profile_entity_ids]

            profile_type = self._classify_profile_type(profile_entities)
            bbox = self._calculate_bounding_box(profile_entities)
            area = self._estimate_area(profile_entities)

            # First profile is usually outer, rest are inner
            is_outer = i == 0

            detected_profile = DetectedProfile(
                profile_id=f"profile_{i}",
                type=profile_type,
                entity_ids=profile_entity_ids,
                is_outer=is_outer,
                bounding_box=bbox,
                area=area
            )
            detected_profiles.append(detected_profile)

        # Identify holes and bosses
        potential_holes = []
        potential_bosses = []

        for profile in detected_profiles:
            if not profile.is_outer:
                if profile.type in [ProfileType.CIRCLE, ProfileType.RECTANGLE]:
                    potential_holes.append(profile.profile_id)
            else:
                potential_bosses.append(profile.profile_id)

        suggestions = self._generate_suggestions(detected_profiles, sketch)

        return SketchAnalysis(
            sketch_id=sketch.sketch_id,
            detected_profiles=detected_profiles,
            potential_holes=potential_holes,
            potential_bosses=potential_bosses,
            symmetry_detected=False,
            suggestions=suggestions
        )

    def _classify_profile_type(self, entities: List[SketchEntity]) -> ProfileType:
        """Classify the type of profile based on entities"""
        if len(entities) == 1 and isinstance(entities[0], CircleEntity):
            return ProfileType.CIRCLE
        elif len(entities) == 4:
            # Check if it's roughly rectangular (4 lines, roughly perpendicular)
            if all(isinstance(e, LineEntity) for e in entities):
                return ProfileType.RECTANGLE
        elif all(isinstance(e, LineEntity) for e in entities):
            return ProfileType.POLYGON
        return ProfileType.COMPLEX

    def _calculate_bounding_box(self, entities: List[SketchEntity]) -> Tuple[float, float, float, float]:
        """Calculate bounding box for profile"""
        points = []

        for entity in entities:
            if isinstance(entity, LineEntity):
                points.append((entity.start.x, entity.start.y))
                points.append((entity.end.x, entity.end.y))
            elif isinstance(entity, CircleEntity):
                points.append((entity.center.x - entity.radius, entity.center.y - entity.radius))
                points.append((entity.center.x + entity.radius, entity.center.y + entity.radius))

        if not points:
            return (0, 0, 0, 0)

        xs = [p[0] for p in points]
        ys = [p[1] for p in points]

        return (min(xs), min(ys), max(xs), max(ys))

    def _estimate_area(self, entities: List[SketchEntity]) -> float:
        """Estimate area of profile using bounding box"""
        bbox = self._calculate_bounding_box(entities)
        return (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])

    def _generate_suggestions(
        self,
        profiles: List[DetectedProfile],
        sketch: Sketch
    ) -> List[str]:
        """Generate suggestions for feature operations"""
        suggestions = []

        outer_count = sum(1 for p in profiles if p.is_outer)
        inner_count = sum(1 for p in profiles if not p.is_outer)

        if outer_count == 1 and inner_count == 0:
            suggestions.append("Single profile detected - suitable for extrusion")

        if inner_count > 0:
            suggestions.append(f"{inner_count} inner profile(s) detected - likely holes or pockets")

        circular_profiles = [p for p in profiles if p.type == ProfileType.CIRCLE]
        if circular_profiles:
            suggestions.append(f"{len(circular_profiles)} circular profile(s) - could be holes or revolve features")

        return suggestions
