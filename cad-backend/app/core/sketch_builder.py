"""
Sketch Builder - Deterministically constructs 2D sketches from interpreted dimensions.

This is the "Missing Layer" between OCR and 3D.
It converts numeric parameters (width: 130, height: 89) into
geometric entities (Line(0,0 to 130,0)).

KEY FIX (from Fix_agents_and_3d_models.txt):
- Create sketches at ORIGIN (0,0) - this is how CAD works
- Use per-view dimensions properly
- Place holes at correct positions relative to the profile
- Preserve view-to-sketch mapping

This matches the "Deterministic Sketch Builder" logic in suggested fixes.

CRITICAL FIX: The sketch must contain:
1. Actual geometric entities (lines, circles, arcs) - NOT just parameters
2. Closed profiles that can be extruded
3. Hole circles that can be cut
4. Proper entity IDs that match feature references
"""
from typing import Dict, List, Any, Optional, Tuple
import uuid

from app.schemas.sketch_schema import (
    Sketch,
    LineEntity,
    CircleEntity,
    ArcEntity,
    Point2D,
    SketchPlane,
    ViewType,
    SketchEntityType,
    SketchConstraint,
    ConstraintType,
)

class SketchBuilder:
    """
    Deterministic sketch generator.
    Converts interpreted parameters into spatially-grounded 2D vector sketches.

    KEY FIX: Now creates sketches at origin (0,0) and uses ACTUAL per-view dimensions
    rather than flattened parameter soup.
    """

    def build_from_dimensions(
        self,
        interpretation: Dict[str, Any],
        dimensions_by_view: Dict[str, Any]
    ) -> Dict[str, List[Sketch]]:
        """
        Build sketches for each view based on interpreted dimensions.

        FIXED: Now uses per-view dimensions instead of global parameters.
        This preserves the critical mapping: view → sketch → feature
        """
        part_type = interpretation.get("part_type", "unknown")
        global_params = interpretation.get("parameters", {})
        sketches_by_view = {}

        # Get all view IDs
        view_ids = list(dimensions_by_view.keys())

        for view_id in view_ids:
            view_data = dimensions_by_view[view_id]
            if not isinstance(view_data, dict):
                continue

            # FIXED: Extract PER-VIEW dimensions instead of using global params
            view_params = self._extract_view_params(view_data, global_params)

            view_type_str = view_data.get("view_type", "front")
            view_type = self._map_view_type(view_type_str)

            view_sketches = []

            if part_type == "revolved_shaft":
                sketch = self._build_revolved_sketch(view_params, view_type, view_id)
                if sketch:
                    view_sketches.append(sketch)

            elif part_type in ["extruded_block", "machined_plate", "unknown"]:
                sketch = self._build_block_sketch(view_params, view_type, view_id, view_data)
                if sketch:
                    view_sketches.append(sketch)

            if view_sketches:
                sketches_by_view[view_id] = view_sketches
                print(f"[SketchBuilder] Created {len(view_sketches)} sketch(es) for view '{view_id}'")

        return sketches_by_view

    def _extract_view_params(
        self,
        view_data: Dict[str, Any],
        global_params: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Extract parameters specific to this view.

        FIXED: Handle multiple dimension data formats:
        1. base_dimensions dict: {"width": 130, "height": 89}
        2. dimensions array: [{"type": "length", "value": 130}, ...]
        3. Global params fallback
        """
        params = {}

        # Get base dimensions from view - try multiple formats
        base_dims = view_data.get("base_dimensions", {})
        dimensions_array = view_data.get("dimensions", [])

        # Method 1: Use base_dimensions if available
        if base_dims and (base_dims.get("width") or base_dims.get("height")):
            params["width"] = base_dims.get("width") or global_params.get("width", 100.0)
            params["height"] = base_dims.get("height") or global_params.get("height", 100.0)
        # Method 2: Parse from dimensions array
        elif dimensions_array:
            # Extract length/width/height values from dimension objects
            lengths = []
            diameters = []
            for dim in dimensions_array:
                if isinstance(dim, dict):
                    dim_type = dim.get("type", "").lower()
                    value = dim.get("value")
                    if value and isinstance(value, (int, float)):
                        if dim_type in ["length", "width", "height", "linear"]:
                            lengths.append(float(value))
                        elif dim_type == "diameter":
                            diameters.append(float(value))

            # Sort lengths descending and assign width/height
            lengths.sort(reverse=True)
            if len(lengths) >= 2:
                params["width"] = lengths[0]
                params["height"] = lengths[1]
                if len(lengths) >= 3:
                    params["depth"] = lengths[2]
                else:
                    params["depth"] = global_params.get("depth", 50.0)
            elif len(lengths) == 1:
                params["width"] = lengths[0]
                params["height"] = global_params.get("height", lengths[0])
                params["depth"] = global_params.get("depth", 50.0)
            else:
                # Fall back to global params
                params["width"] = global_params.get("width", 100.0)
                params["height"] = global_params.get("height", 100.0)
                params["depth"] = global_params.get("depth", 50.0)

            # Extract holes from diameters
            holes_from_dims = []
            for dia in diameters:
                holes_from_dims.append({
                    "type": "circular_hole",
                    "diameter": dia,
                    "position": "center"  # Default position
                })
            if holes_from_dims:
                params["holes"] = holes_from_dims
        else:
            # Method 3: Fall back to global params
            params["width"] = global_params.get("width", 100.0)
            params["height"] = global_params.get("height", 100.0)

        # Ensure depth is set
        if "depth" not in params:
            params["depth"] = global_params.get("depth", 50.0)

        # Get features from view
        params["features"] = view_data.get("features", [])

        # Merge holes from global params if not already set
        if "holes" not in params:
            params["holes"] = global_params.get("holes", [])
        else:
            # Add any additional holes from global params
            params["holes"].extend(global_params.get("holes", []))

        # Get diameters for revolved parts
        params["outer_diameter"] = global_params.get("outer_diameter", 50.0)
        params["bore_diameter"] = global_params.get("bore_diameter")
        params["overall_length"] = global_params.get("overall_length", 100.0)

        # Get fillets/radii
        params["fillets"] = global_params.get("fillets", [])
        params["fillet_radii"] = global_params.get("fillet_radii", [])

        print(f"[SketchBuilder] Extracted params: width={params.get('width')}, height={params.get('height')}, depth={params.get('depth')}, holes={len(params.get('holes', []))}")

        return params

    def _build_block_sketch(
        self,
        params: Dict[str, Any],
        view_type: ViewType,
        view_id: str,
        view_data: Dict[str, Any]
    ) -> Optional[Sketch]:
        """
        Build rectangular sketch for block/plate.

        FIXED:
        1. Create sketch at ORIGIN (not centered) - standard CAD practice
        2. Use actual per-view dimensions
        3. Place holes at correct positions
        """
        width = params.get("width", 100.0)
        height = params.get("height", 100.0)
        depth = params.get("depth", 50.0)

        # Select dimensions based on view type
        if view_type == ViewType.FRONT:
            w, h = width, height
        elif view_type == ViewType.TOP:
            w, h = width, depth
        elif view_type == ViewType.RIGHT or view_type == ViewType.LEFT:
            w, h = depth, height
        else:
            w, h = width, height

        entities = []

        # FIXED: Create rectangle at ORIGIN (0,0) extending to (w, h)
        # This is how CAD systems work - origin-based, not center-based
        p1 = Point2D(x=0, y=0)
        p2 = Point2D(x=w, y=0)
        p3 = Point2D(x=w, y=h)
        p4 = Point2D(x=0, y=h)

        # Create lines in order (important for wire building)
        entities.append(LineEntity(id=f"line_{view_id}_bottom", start=p1, end=p2))
        entities.append(LineEntity(id=f"line_{view_id}_right", start=p2, end=p3))
        entities.append(LineEntity(id=f"line_{view_id}_top", start=p3, end=p4))
        entities.append(LineEntity(id=f"line_{view_id}_left", start=p4, end=p1))

        # First profile is the outer rectangle
        closed_profiles = [[e.id for e in entities]]

        # FIXED: Add holes from view-specific features
        view_features = params.get("features", [])
        hole_features = [f for f in view_features if f.get("type") == "circular_hole"]

        # Include global holes only if no view-specific holes exist
        # This prevents duplication
        global_holes = params.get("holes", []) if not hole_features else []
        all_holes = hole_features + global_holes

        for i, hole in enumerate(all_holes):
            h_dia = hole.get("diameter", 10.0)
            position = hole.get("position", "center")

            # FIXED: Calculate hole position based on position description
            h_x, h_y = self._calculate_hole_position(
                position=position,
                width=w,
                height=h,
                hole_data=hole
            )

            h_id = f"hole_{view_id}_{i}"
            circle = CircleEntity(
                id=h_id,
                center=Point2D(x=h_x, y=h_y),
                radius=h_dia / 2.0
            )
            entities.append(circle)
            closed_profiles.append([h_id])
            print(f"[SketchBuilder] Added hole Ø{h_dia} at ({h_x:.1f}, {h_y:.1f}) in view '{view_id}'")

        # Add boss features (circular protrusions)
        boss_features = [f for f in view_features if f.get("type") == "boss"]
        for i, boss in enumerate(boss_features):
            b_radius = boss.get("radius", 10.0)
            position = boss.get("position", "center")

            b_x, b_y = self._calculate_hole_position(
                position=position,
                width=w,
                height=h,
                hole_data=boss
            )

            b_id = f"boss_{view_id}_{i}"
            circle = CircleEntity(
                id=b_id,
                center=Point2D(x=b_x, y=b_y),
                radius=b_radius
            )
            entities.append(circle)
            closed_profiles.append([b_id])
            print(f"[SketchBuilder] Added boss R{b_radius} at ({b_x:.1f}, {b_y:.1f}) in view '{view_id}'")

        # Add fillet arcs if specified
        fillet_features = [f for f in view_features if f.get("type") == "fillet"]
        # Note: Fillets are applied as post-processing, not in sketch

        return Sketch(
            sketch_id=f"sketch_{view_id}_ideal",
            view=view_type,
            plane=SketchPlane.XY,
            entities=entities,
            closed_profiles=closed_profiles,
            confidence=1.0,
            warnings=[]
        )

    def _calculate_hole_position(
        self,
        position: Any,
        width: float,
        height: float,
        hole_data: Dict[str, Any]
    ) -> Tuple[float, float]:
        """
        Calculate hole center position based on position description.

        FIXED: Now handles various position formats:
        - String: "center", "top_left", etc.
        - Dict: {"x": 25, "y": 44.5}
        - None: defaults to center
        """
        # Handle dict position format
        if isinstance(position, dict):
            x = position.get('x', width / 2)
            y = position.get('y', height / 2)
            return (x, y)

        # Check for explicit coordinates in hole_data
        x = None
        y = None

        if "distance_from_left_edge" in hole_data:
            x = hole_data["distance_from_left_edge"]

        if "distance_from_top_edge" in hole_data:
            y = height - hole_data["distance_from_top_edge"]
        elif "distance_from_bottom_edge" in hole_data:
            y = hole_data["distance_from_bottom_edge"]

        # If we have explicit coordinates, use them
        if x is not None and y is not None:
            return (x, y)

        # Otherwise, interpret position string
        position_str = position.lower() if isinstance(position, str) and position else "center"

        if "center" in position_str:
            return (width / 2, height / 2)
        elif "top_right" in position_str:
            return (width * 0.75, height * 0.75)
        elif "top_left" in position_str:
            return (width * 0.25, height * 0.75)
        elif "bottom_right" in position_str:
            return (width * 0.75, height * 0.25)
        elif "bottom_left" in position_str:
            return (width * 0.25, height * 0.25)
        elif "right" in position_str:
            return (width * 0.8, height / 2)
        elif "left" in position_str:
            return (width * 0.2, height / 2)
        elif "top" in position_str:
            return (width / 2, height * 0.8)
        elif "bottom" in position_str:
            return (width / 2, height * 0.2)
        else:
            # Default to center
            return (width / 2, height / 2)

    def _build_revolved_sketch(
        self,
        params: Dict[str, Any],
        view_type: ViewType,
        view_id: str
    ) -> Optional[Sketch]:
        """
        Build sketch for revolved part.

        FIXED: Create at origin for proper CAD workflow.
        """
        outer_dia = params.get("outer_diameter", 50.0)
        length = params.get("overall_length", 100.0)
        bore_dia = params.get("bore_diameter")

        entities = []
        closed_profiles = []

        if view_type == ViewType.FRONT or view_type == ViewType.RIGHT:
            # Revolved side view is a rectangle (half-profile for revolve)
            # For a full revolve, we use the full cross-section
            w, h = length, outer_dia

            # FIXED: Origin-based rectangle
            p1 = Point2D(x=0, y=0)
            p2 = Point2D(x=w, y=0)
            p3 = Point2D(x=w, y=h)
            p4 = Point2D(x=0, y=h)

            entities.append(LineEntity(id=f"line_{view_id}_bottom", start=p1, end=p2))
            entities.append(LineEntity(id=f"line_{view_id}_right", start=p2, end=p3))
            entities.append(LineEntity(id=f"line_{view_id}_top", start=p3, end=p4))
            entities.append(LineEntity(id=f"line_{view_id}_left", start=p4, end=p1))
            closed_profiles.append([e.id for e in entities])

            # Add bore as inner circle if viewing cross-section
            if bore_dia:
                # Bore is centered vertically
                bore_id = f"bore_{view_id}"
                entities.append(CircleEntity(
                    id=bore_id,
                    center=Point2D(x=w/2, y=h/2),
                    radius=bore_dia / 2.0
                ))
                closed_profiles.append([bore_id])

        elif view_type == ViewType.TOP:
            # Revolved top view is concentric circles at origin
            c1_id = f"outer_dia_{view_id}"
            entities.append(CircleEntity(
                id=c1_id,
                center=Point2D(x=0, y=0),
                radius=outer_dia / 2.0
            ))
            closed_profiles.append([c1_id])

            if bore_dia:
                c2_id = f"bore_dia_{view_id}"
                entities.append(CircleEntity(
                    id=c2_id,
                    center=Point2D(x=0, y=0),
                    radius=bore_dia / 2.0
                ))
                closed_profiles.append([c2_id])

        return Sketch(
            sketch_id=f"sketch_{view_id}_ideal",
            view=view_type,
            plane=SketchPlane.XY,
            entities=entities,
            closed_profiles=closed_profiles,
            confidence=1.0,
            warnings=[]
        )

    def _map_view_type(self, vt: str) -> ViewType:
        """Map view type string to enum."""
        if not vt:
            return ViewType.FRONT
        vt = vt.lower()
        if "front" in vt: return ViewType.FRONT
        if "top" in vt: return ViewType.TOP
        if "right" in vt: return ViewType.RIGHT
        if "left" in vt: return ViewType.LEFT
        if "bottom" in vt: return ViewType.BOTTOM
        return ViewType.FRONT
