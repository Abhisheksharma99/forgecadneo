"""
Feature Tree Builder - Converts user-confirmed sketch intents into feature trees.

This is DETERMINISTIC - NO AI guessing.

User says: "This profile is an extrusion, depth 75mm"
System outputs: ExtrudeFeature(sketch_id="...", depth=75, operation="add")

No ambiguity, no hallucinations.

FIXED ISSUES:
1. Now preserves view-to-operation mapping (which view defines which sketch)
2. Uses actual dimensions from user input instead of hardcoded values
3. Processes holes defined by user
4. Maintains feature order as specified by user
"""
from typing import List, Dict, Any, Optional
from app.schemas.feature_tree_schema import (
    FeatureTree,
    ExtrudeFeatureTree,
    RevolveFeatureTree,
    FilletFeatureTree,
    ChamferFeatureTree,
    HoleFeatureTree,
    FeatureOperation,
    ExtrudeEndType,
    Direction3D,
    Point3D,
    Material,
    PartUnits,
    HoleType,
)
from app.schemas.sketch_schema import Sketch, ViewType


class FeatureTreeBuilder:
    """
    Builds CAD-native feature trees from user-confirmed sketch intents.

    This replaces the broken "AI guesses geometry" approach.

    KEY FIX: Now preserves the mapping:
    - View → Sketch → Profile → Operation
    - Each feature knows which view it came from
    - Dimensions are linked to features, not flattened
    """

    def __init__(self):
        self.view_to_sketch_map: Dict[str, str] = {}
        self.dimension_lookup: Dict[str, Any] = {}

    def build_from_confirmations(
        self,
        sketches: Dict[str, Any],
        confirmations: List[Dict[str, Any]],
        dimensions: Dict[str, Any]
    ) -> FeatureTree:
        """
        Build feature tree from user confirmations.

        Args:
            sketches: Sketches by view (from step 3.5)
            confirmations: User-confirmed feature intents (from step 3.5b)
            dimensions: Extracted dimensions (from step 3)

        Returns:
            Complete FeatureTree ready for execution
        """
        if not confirmations:
            # NEW: If no manual confirmations, try heuristics
            print("[FeatureTreeBuilder] No manual confirmations found - using heuristics")
            return self.build_from_heuristics(sketches, dimensions)

        features = []

        # Build dimension lookup for easy access
        self._build_dimension_lookup(dimensions)

        # Build view-to-sketch mapping
        self._build_view_sketch_map(sketches)

        # Sort confirmations by order (user-specified execution order)
        sorted_confirmations = sorted(
            confirmations,
            key=lambda c: c.get("order", 0)
        )

        # Process each confirmation in order
        for idx, conf in enumerate(sorted_confirmations):
            operation = conf.get("operation")
            view_id = conf.get("view_id")

            # Log the mapping for debugging
            print(f"[FeatureTreeBuilder] Processing {operation} from view={view_id}, "
                  f"profile={conf.get('profile_id')}, order={conf.get('order', idx)}")

            if operation in ["extrude", "cut"]:
                feature = self._build_extrude_feature(conf, sketches, dimensions)
                features.append(feature)

            elif operation in ["revolve", "revolve_cut"]:
                feature = self._build_revolve_feature(conf, sketches, dimensions)
                features.append(feature)

            elif operation == "fillet":
                feature = self._build_fillet_feature(conf, dimensions)
                features.append(feature)

            elif operation == "chamfer":
                feature = self._build_chamfer_feature(conf, dimensions)
                features.append(feature)

        # Also process any holes defined by user
        features.extend(self._build_hole_features(dimensions))

        # Build complete feature tree
        feature_tree = FeatureTree(
            part_name="ReconstructedPart",
            units=PartUnits.MM,
            material=Material(name="Steel"),
            origin=Point3D(x=0, y=0, z=0),
            features=features,
            metadata={
                "source": "sketch_based_reconstruction",
                "confirmation_count": len(confirmations),
                "view_to_sketch_map": self.view_to_sketch_map,
                "total_features": len(features)
            }
        )

        return feature_tree

    def _build_dimension_lookup(self, dimensions: Dict[str, Any]):
        """
        Build a lookup table for dimensions for easy access.

        Maps: dimension_id → dimension_data
        Also indexes by type (diameter, radius, linear, etc.)
        """
        self.dimension_lookup = {
            "by_id": {},
            "by_type": {
                "diameter": [],
                "radius": [],
                "linear": [],
                "chamfer": [],
                "angle": [],
                "thread": []
            },
            "by_view": dimensions
        }

        for view_id, view_data in dimensions.items():
            dims = view_data.get("dimensions", []) if isinstance(view_data, dict) else []
            for dim in dims:
                dim_id = dim.get("id", f"{view_id}_{len(self.dimension_lookup['by_id'])}")
                dim["view_id"] = view_id  # Track source view
                self.dimension_lookup["by_id"][dim_id] = dim

                dim_type = dim.get("type", "linear")
                if dim_type in self.dimension_lookup["by_type"]:
                    self.dimension_lookup["by_type"][dim_type].append(dim)

    def _build_view_sketch_map(self, sketches: Dict[str, Any]):
        """
        Build view-to-sketch mapping.

        This preserves the critical relationship:
        view_id → sketch_id → profile_ids
        """
        self.view_to_sketch_map = {}

        for view_id, view_data in sketches.items():
            sketch_list = view_data.get("sketches", [])
            for sketch in sketch_list:
                sketch_id = sketch.get("sketch_id")
                if sketch_id:
                    self.view_to_sketch_map[view_id] = sketch_id

    def _get_dimension_value(
        self,
        dim_refs: List[str],
        dim_type: str = None,
        default: float = 50.0
    ) -> float:
        """
        Get dimension value from references or lookup.

        Args:
            dim_refs: List of dimension IDs to look up
            dim_type: Type of dimension to search for if refs not found
            default: Default value if nothing found

        Returns:
            Dimension value
        """
        # First try explicit references
        for ref in (dim_refs or []):
            if ref in self.dimension_lookup.get("by_id", {}):
                return self.dimension_lookup["by_id"][ref].get("value", default)

        # Then try by type
        if dim_type and dim_type in self.dimension_lookup.get("by_type", {}):
            dims_of_type = self.dimension_lookup["by_type"][dim_type]
            if dims_of_type:
                return dims_of_type[0].get("value", default)

        return default

    def _build_extrude_feature(
        self,
        confirmation: Dict[str, Any],
        sketches: Dict[str, Any],
        dimensions: Dict[str, Any]
    ) -> ExtrudeFeatureTree:
        """
        Build extrude feature from confirmation.

        User told us:
        - Which sketch/profile to extrude
        - Whether to add or remove material
        - How deep to extrude
        - Direction

        We just translate this to ExtrudeFeatureTree - NO guessing.
        """
        sketch_id = confirmation["sketch_id"]
        profile_id = confirmation.get("profile_id")
        is_add_material = confirmation.get("is_add_material", True)
        depth = confirmation.get("depth")
        end_type_str = confirmation.get("end_type", "blind")
        direction = confirmation.get("direction")

        # Map end type
        end_type_map = {
            "blind": ExtrudeEndType.BLIND,
            "through_all": ExtrudeEndType.THROUGH_ALL,
            "up_to_surface": ExtrudeEndType.UP_TO_SURFACE,
            "up_to_next": ExtrudeEndType.UP_TO_NEXT,
        }
        end_type = end_type_map.get(end_type_str, ExtrudeEndType.BLIND)

        # Parse direction
        if direction:
            dir_vec = Direction3D(**direction)
        else:
            # Default: +Z for add, -Z for cut
            dir_vec = Direction3D(x=0, y=0, z=1 if is_add_material else -1)

        # Determine operation type
        operation = "add" if is_add_material else "cut"
        feature_type = FeatureOperation.EXTRUDE if is_add_material else FeatureOperation.CUT

        feature = ExtrudeFeatureTree(
            id=f"feature_{sketch_id}_{profile_id or 'main'}",
            type=feature_type,
            name=f"{'Extrude' if is_add_material else 'Cut'} from {sketch_id}",
            sketch_id=sketch_id,
            profile_id=profile_id,
            direction=dir_vec,
            depth=depth,
            end_type=end_type,
            operation=operation,
            suppressed=False
        )

        return feature

    def _build_revolve_feature(
        self,
        confirmation: Dict[str, Any],
        sketches: Dict[str, Any],
        dimensions: Dict[str, Any]
    ) -> RevolveFeatureTree:
        """Build revolve feature from confirmation"""
        sketch_id = confirmation["sketch_id"]
        profile_id = confirmation.get("profile_id")
        is_add_material = confirmation.get("is_add_material", True)
        revolve_angle = confirmation.get("revolve_angle", 360.0)
        revolve_axis_entity_id = confirmation.get("revolve_axis_entity_id")

        # For revolve, we need an axis
        # User should have specified which entity to use as axis
        # For now, use default Z-axis through origin
        axis_start = Point3D(x=0, y=0, z=0)
        axis_end = Point3D(x=0, y=0, z=100)

        operation = "add" if is_add_material else "cut"
        feature_type = FeatureOperation.REVOLVE if is_add_material else FeatureOperation.REVOLVE_CUT

        feature = RevolveFeatureTree(
            id=f"feature_{sketch_id}_{profile_id or 'main'}",
            type=feature_type,
            name=f"{'Revolve' if is_add_material else 'Revolve Cut'} from {sketch_id}",
            sketch_id=sketch_id,
            profile_id=profile_id,
            axis_start=axis_start,
            axis_end=axis_end,
            angle=revolve_angle,
            operation=operation,
            suppressed=False
        )

        return feature

    def _build_fillet_feature(
        self,
        confirmation: Dict[str, Any],
        dimensions: Dict[str, Any]
    ) -> FilletFeatureTree:
        """
        Build fillet feature from confirmation.

        User specifies:
        - Which edges to fillet
        - Radius
        """
        profile_id = confirmation.get("profile_id", "manual")
        radius = confirmation.get("depth", 5.0)  # Using depth field for radius
        dim_refs = confirmation.get("dimension_refs", [])

        # Try to get radius from dimension references
        if dim_refs:
            radius = self._get_dimension_value(dim_refs, "radius", radius)

        return FilletFeatureTree(
            id=f"fillet_{profile_id}",
            type=FeatureOperation.FILLET,
            name=f"Fillet R{radius}",
            radius=radius,
            edge_ids=confirmation.get("edge_ids", []),
            suppressed=False
        )

    def _build_chamfer_feature(
        self,
        confirmation: Dict[str, Any],
        dimensions: Dict[str, Any]
    ) -> ChamferFeatureTree:
        """
        Build chamfer feature from confirmation.

        User specifies:
        - Which edges to chamfer
        - Distance (or angle + distance)
        """
        profile_id = confirmation.get("profile_id", "manual")
        distance = confirmation.get("depth", 2.0)  # Using depth field for distance
        dim_refs = confirmation.get("dimension_refs", [])

        # Try to get distance from dimension references
        if dim_refs:
            distance = self._get_dimension_value(dim_refs, "chamfer", distance)

        return ChamferFeatureTree(
            id=f"chamfer_{profile_id}",
            type=FeatureOperation.CHAMFER,
            name=f"Chamfer C{distance}",
            distance=distance,
            angle=confirmation.get("angle", 45.0),
            edge_ids=confirmation.get("edge_ids", []),
            suppressed=False
        )

    def _build_hole_features(self, dimensions: Dict[str, Any]) -> List[HoleFeatureTree]:
        """
        Build hole features from user-defined holes.

        Holes are defined in dimensions by view, in the "holes" array.
        """
        hole_features = []

        for view_id, view_data in dimensions.items():
            if not isinstance(view_data, dict):
                continue

            holes = view_data.get("holes", [])
            for hole in holes:
                hole_id = hole.get("id", f"hole_{len(hole_features)}")
                diameter = hole.get("diameter", 10.0)
                depth = hole.get("depth")
                # Map string hole type to enum
                ht_str = hole.get("type", "simple").lower()
                ht_map = {
                    "simple": HoleType.SIMPLE,
                    "counterbore": HoleType.COUNTERBORE,
                    "countersink": HoleType.COUNTERSINK,
                    "tapped": HoleType.TAPPED
                }
                hole_type = ht_map.get(ht_str, HoleType.SIMPLE)
                
                count = hole.get("count", 1)

                # Build the hole feature
                hole_feature = HoleFeatureTree(
                    id=hole_id,
                    type=FeatureOperation.HOLE,
                    name=f"{count}x Ø{diameter} {ht_str.title()} Hole",
                    hole_type=hole_type,
                    diameter=diameter,
                    depth=depth or 100.0,
                    through_all=depth is None,
                    position=Point3D(
                        x=hole.get("distance_from_left_edge", 0.0),
                        y=hole.get("distance_from_top_edge", 0.0),
                        z=0.0
                    ),
                    direction=Direction3D(x=0, y=0, z=-1),
                    suppressed=False
                )

                hole_features.append(hole_feature)

        return hole_features

    def build_from_heuristics(
        self,
        sketches: Dict[str, Any],
        dimensions: Dict[str, Any]
    ) -> FeatureTree:
        """
        Build feature tree using CAD heuristics (the 'Master Prompt' logic).

        Rules:
        1. First closed sketch → base extrude
        2. Side view gives extrude depth
        3. Inner circles → holes (cuts)
        4. Radii → fillets

        CRITICAL FIX from Fix_agents_and_3d_models.txt:
        - Features MUST reference actual sketch IDs
        - Base extrude uses the OUTER profile (rectangle)
        - Inner circles are CUT features, not separate sketches
        - Proper feature ordering: base → holes → fillets
        """
        features = []
        self._build_dimension_lookup(dimensions)

        # 1. Identify primary view and base depth
        all_views = list(sketches.keys())
        if not all_views:
            print("[FeatureTreeBuilder] No views found, returning empty tree")
            return self._build_empty_tree()

        primary_view = all_views[0]

        # FIXED: Calculate base depth more robustly
        base_depth = self._calculate_extrusion_depth(dimensions, primary_view)
        print(f"[FeatureTreeBuilder] Calculated base_depth = {base_depth}mm from dimensions")

        # 2. Get the primary sketch
        view_sketches = sketches.get(primary_view, {}).get("sketches", [])
        if not view_sketches:
            print(f"[FeatureTreeBuilder] No sketches found for primary view {primary_view}")
            return self._build_empty_tree()

        main_sketch = view_sketches[0]
        sketch_id = main_sketch.get("sketch_id")

        # 3. CRITICAL FIX: Analyze the sketch to find outer profile and inner holes
        entities = main_sketch.get("entities", [])
        closed_profiles = main_sketch.get("closed_profiles", [])

        print(f"[FeatureTreeBuilder] Main sketch {sketch_id} has {len(entities)} entities, {len(closed_profiles)} closed profiles")

        # Separate line entities (outer profile) from circle entities (holes)
        line_entities = [e for e in entities if e.get("type") in ["line", "LINE", "SketchEntityType.LINE"]]
        circle_entities = [e for e in entities if e.get("type") in ["circle", "CIRCLE", "SketchEntityType.CIRCLE"]]

        print(f"[FeatureTreeBuilder] Found {len(line_entities)} lines, {len(circle_entities)} circles")

        # 4. FIXED: Base extrude uses the sketch (the outer rectangle profile)
        # The executor will build the wire from line entities
        base_extrude = ExtrudeFeatureTree(
            id=f"base_extrude_{sketch_id}",
            type=FeatureOperation.EXTRUDE,
            name=f"Base Extrude ({primary_view})",
            sketch_id=sketch_id,
            profile_id="outer_profile",  # Indicates to use lines, not circles
            operation="add",
            depth=base_depth,
            direction=Direction3D(x=0, y=0, z=1),
            end_type=ExtrudeEndType.BLIND
        )
        features.append(base_extrude)
        print(f"[FeatureTreeBuilder] Added base extrude: depth={base_depth}")

        # 5. FIXED: Each circle in the sketch becomes a CUT feature (hole)
        for i, circle_entity in enumerate(circle_entities):
            circle_id = circle_entity.get("id", f"circle_{i}")
            center = circle_entity.get("center", {})
            radius = circle_entity.get("radius", 10.0)

            # Create a hole feature that references this specific circle
            hole_cut = ExtrudeFeatureTree(
                id=f"hole_cut_{circle_id}",
                type=FeatureOperation.CUT,
                name=f"Hole Ø{radius * 2:.1f}mm",
                sketch_id=sketch_id,
                profile_id=circle_id,  # Reference the specific circle entity
                operation="cut",
                depth=base_depth + 10,  # Cut through
                direction=Direction3D(x=0, y=0, z=-1),
                end_type=ExtrudeEndType.THROUGH_ALL
            )
            features.append(hole_cut)
            print(f"[FeatureTreeBuilder] Added hole cut: {circle_id}, r={radius}")

        # 6. Also add holes from dimension-extracted features
        hole_features = self._build_hole_features(dimensions)
        # Only add if not already covered by sketch circles
        existing_diameters = {c.get("radius", 0) * 2 for c in circle_entities}
        for hf in hole_features:
            if hf.diameter not in existing_diameters:
                features.append(hf)
                print(f"[FeatureTreeBuilder] Added dimension-based hole: Ø{hf.diameter}")

        # 7. Add fillets from radii (but NOT the ones that are hole radii)
        hole_radii = {c.get("radius", 0) for c in circle_entities}
        radii_dims = self.dimension_lookup.get("by_type", {}).get("radius", [])
        for i, r in enumerate(radii_dims):
            r_val = r.get("value", 0)
            # Skip if this radius matches a hole radius
            if r_val in hole_radii:
                continue
            # Skip if this looks like a hole/boss feature
            if r.get("measures") in ["hole_radius", "boss_radius"]:
                continue
            fillet = FilletFeatureTree(
                id=f"heuristic_fillet_{i}",
                type=FeatureOperation.FILLET,
                name=f"Fillet R{r_val}",
                edge_ids=[],
                radius=r_val
            )
            features.append(fillet)
            print(f"[FeatureTreeBuilder] Added fillet: R{r_val}")

        print(f"[FeatureTreeBuilder] Total features created: {len(features)}")

        return FeatureTree(
            part_name="HeuristicPart",
            units=PartUnits.MM,
            material=Material(name="Steel"),
            origin=Point3D(x=0, y=0, z=0),
            features=features,
            metadata={
                "source": "heuristics_fixed",
                "total_features": len(features),
                "primary_view": primary_view,
                "sketch_id": sketch_id,
                "base_depth": base_depth
            }
        )

    def _build_empty_tree(self) -> FeatureTree:
        return FeatureTree(
            part_name="EmptyPart",
            units=PartUnits.MM,
            material=Material(name="Steel"),
            origin=Point3D(x=0, y=0, z=0),
            features=[]
        )

    def _calculate_extrusion_depth(
        self,
        dimensions: Dict[str, Any],
        primary_view: str
    ) -> float:
        """
        Calculate extrusion depth from cross-view dimension correlation.

        THIS IS THE KEY FIX from Fix_agents_and_3d_models.txt:
        - Don't just flatten all dimensions into a soup
        - Use view-specific dimensions to determine depth

        Logic:
        1. Primary view (e.g., front) defines the profile (width x height)
        2. Side/secondary views define the DEPTH
        3. Look for linear dimensions in secondary views that represent depth

        Args:
            dimensions: Dimensions by view
            primary_view: The view ID being extruded

        Returns:
            Calculated depth in mm
        """
        # Collect all linear dimensions by view
        linear_by_view = {}
        all_linears = []

        for view_id, view_data in dimensions.items():
            if not isinstance(view_data, dict):
                continue

            view_linears = []
            # Get base dimensions
            base_dims = view_data.get("base_dimensions", {})
            if base_dims.get("width"):
                view_linears.append(base_dims["width"])
            if base_dims.get("height"):
                view_linears.append(base_dims["height"])

            # Get explicit dimensions
            for dim in view_data.get("dimensions", []):
                if dim.get("type") == "linear":
                    view_linears.append(dim.get("value", 0))
                    all_linears.append(dim.get("value", 0))

            linear_by_view[view_id] = view_linears

        # Get primary view dimensions
        primary_dims = linear_by_view.get(primary_view, [])

        # Find a dimension from another view that's NOT in the primary view
        # This is likely the depth (third dimension)
        for view_id, view_dims in linear_by_view.items():
            if view_id == primary_view:
                continue
            for dim in view_dims:
                # If this dimension doesn't match primary view dims closely, it's depth
                is_different = True
                for p_dim in primary_dims:
                    if abs(dim - p_dim) < 5:  # Within 5mm tolerance
                        is_different = False
                        break
                if is_different and dim > 10:  # Reasonable minimum depth
                    print(f"[FeatureTreeBuilder] Depth {dim}mm from view '{view_id}'")
                    return dim

        # Fallback: Use third largest dimension across all views
        if all_linears:
            sorted_dims = sorted(set(all_linears), reverse=True)
            if len(sorted_dims) >= 3:
                depth = sorted_dims[2]
                print(f"[FeatureTreeBuilder] Depth {depth}mm (3rd largest dimension)")
                return depth
            elif len(sorted_dims) >= 1:
                # Use smallest as depth
                depth = sorted_dims[-1]
                print(f"[FeatureTreeBuilder] Depth {depth}mm (smallest dimension)")
                return depth

        # Ultimate fallback
        print("[FeatureTreeBuilder] Using default depth 50mm")
        return 50.0
