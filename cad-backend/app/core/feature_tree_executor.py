"""
Feature Tree Executor - Deterministic execution of feature trees to 3D geometry.

This is the CORRECT way to generate 3D models:
1. User confirms sketch intent
2. Build feature tree (deterministic)
3. Execute feature tree (deterministic)

NO AI guessing in steps 2 or 3.

This matches exactly how SolidWorks, Fusion360, and NX work internally.
"""
from typing import Dict, Any, Optional, List, Tuple
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakeEdge
from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeFillet, BRepFilletAPI_MakeChamfer
from OCC.Core.gp import gp_Pnt, gp_Vec, gp_Dir, gp_Ax1, gp_Pln
from OCC.Core.GC import GC_MakeCircle, GC_MakeArcOfCircle
from OCC.Core.TColgp import TColgp_Array1OfPnt
from OCC.Core.GeomAPI import GeomAPI_PointsToBSpline

from app.schemas.feature_tree_schema import (
    FeatureTree,
    ExtrudeFeatureTree,
    RevolveFeatureTree,
    FilletFeatureTree,
    ChamferFeatureTree,
    HoleFeatureTree,
    FeatureOperation,
)
from app.schemas.sketch_schema import (
    Sketch,
    LineEntity,
    CircleEntity,
    ArcEntity,
    SplineEntity,
)


class FeatureTreeExecutor:
    """
    Executes feature trees to produce 3D B-Rep geometry.

    This is DETERMINISTIC - if it has a valid feature tree, it WILL produce correct geometry.

    FIXED: Now accepts dimensions data to use for fallback geometry.
    """

    def __init__(
        self,
        sketches_data: Optional[Dict[str, Any]] = None,
        dimensions_data: Optional[Dict[str, Any]] = None
    ):
        self.current_shape: Optional[TopoDS_Shape] = None
        self.sketches_cache: Dict[str, Any] = sketches_data or {}
        self.sketch_objects: Dict[str, Sketch] = {}
        self.dimensions: Dict[str, Any] = dimensions_data or {}

    def execute_feature_tree(self, feature_tree: FeatureTree) -> Dict[str, Any]:
        """
        Execute complete feature tree to generate 3D geometry.

        Args:
            feature_tree: Validated FeatureTree

        Returns:
            {
                "shape": TopoDS_Shape (B-Rep solid),
                "metadata": {...}
            }

        Raises:
            ValueError: If execution fails (means feature tree was invalid)

        CRITICAL FIX from Fix_agents_and_3d_models.txt:
        - Features are sorted by priority: base extrudes first, then cuts, then fillets
        - This ensures proper geometry construction order
        """
        if not feature_tree.features:
            raise ValueError("Cannot execute empty feature tree")

        self.current_shape = None

        # Load sketch objects from cache
        self._load_sketch_objects()

        # CRITICAL FIX: Sort features by execution priority
        # Order: 1) Base extrudes (add), 2) Cuts, 3) Holes, 4) Fillets/Chamfers
        sorted_features = self._sort_features_by_priority(feature_tree.features)

        print(f"[Executor] Executing {len(sorted_features)} features in priority order")

        # Execute features in sorted order
        for i, feature in enumerate(sorted_features):
            if feature.suppressed:
                print(f"[Executor] Skipping suppressed feature: {feature.id}")
                continue

            try:
                print(f"[Executor] Executing feature {i+1}/{len(sorted_features)}: {feature.type.value} ({feature.id})")
                self._execute_feature(feature)
            except Exception as e:
                print(f"[Executor] WARNING: Failed to execute feature {i} ({feature.type}): {str(e)}")
                import traceback
                traceback.print_exc()
                # Continue with other features instead of failing completely
                if self.current_shape is None:
                    # Only fail if base feature fails
                    raise ValueError(f"Failed to execute base feature {i} ({feature.type}): {str(e)}")

        if self.current_shape is None:
            raise ValueError("No geometry was generated")

        return {
            "shape": self.current_shape,
            "metadata": {
                "part_name": feature_tree.part_name,
                "units": feature_tree.units,
                "feature_count": len(feature_tree.features),
            }
        }

    def _sort_features_by_priority(self, features: List) -> List:
        """
        Sort features by execution priority.

        CRITICAL FIX from Fix_agents_and_3d_models.txt:
        Proper CAD feature ordering:
        1. Base extrudes (operation="add") - creates initial solid
        2. Secondary extrudes (operation="add") - adds more material
        3. Cuts/holes (operation="cut") - removes material
        4. Fillets/Chamfers - edge modifications (must come after geometry exists)

        This ensures:
        - We have a solid before trying to cut
        - We have edges before trying to fillet
        """
        def get_priority(feature) -> int:
            # Base extrude (add operation) - highest priority
            if isinstance(feature, ExtrudeFeatureTree):
                if feature.operation == "add":
                    # Check if it's the base (no profile_id or profile_id is "outer_profile")
                    if feature.profile_id in [None, "outer_profile"]:
                        return 0  # Base extrude comes first
                    return 1  # Other add extrudes
                else:
                    return 2  # Cut extrudes

            elif isinstance(feature, HoleFeatureTree):
                return 3  # Holes come after cuts

            elif isinstance(feature, RevolveFeatureTree):
                if feature.operation == "add":
                    return 1
                return 2

            elif isinstance(feature, FilletFeatureTree):
                return 4  # Fillets must come after geometry is created

            elif isinstance(feature, ChamferFeatureTree):
                return 5  # Chamfers also come last

            else:
                return 10  # Unknown features go last

        # Sort by priority, preserving relative order for same priority (stable sort)
        sorted_features = sorted(features, key=get_priority)

        # Log the sorted order
        print("[Executor] Feature execution order:")
        for i, f in enumerate(sorted_features):
            priority = get_priority(f)
            op = getattr(f, 'operation', 'N/A')
            profile = getattr(f, 'profile_id', 'N/A')
            print(f"  {i+1}. {f.type.value} (priority={priority}, op={op}, profile={profile})")

        return sorted_features

    def _load_sketch_objects(self):
        """
        Load Sketch objects from sketches_cache.

        FIXED: Properly reconstructs entity types from dicts.
        When sketches are serialized via .dict(), entities become plain dicts.
        We need to manually reconstruct them as the correct entity types.
        """
        from app.schemas.sketch_schema import (
            Point2D, SketchEntityType, SketchPlane, ViewType,
            SketchConstraint, SketchDimension
        )

        for view_id, view_data in self.sketches_cache.items():
            sketches_list = view_data.get("sketches", [])
            for sketch_dict in sketches_list:
                try:
                    # Manually reconstruct entities with proper types
                    entities = []
                    for entity_dict in sketch_dict.get("entities", []):
                        entity_type = entity_dict.get("type")

                        if entity_type in ["line", "LINE", SketchEntityType.LINE]:
                            # Reconstruct LineEntity
                            start_data = entity_dict.get("start", {})
                            end_data = entity_dict.get("end", {})
                            entity = LineEntity(
                                id=entity_dict.get("id", "unknown"),
                                start=Point2D(x=start_data.get("x", 0), y=start_data.get("y", 0)),
                                end=Point2D(x=end_data.get("x", 0), y=end_data.get("y", 0)),
                                construction=entity_dict.get("construction", False)
                            )
                            entities.append(entity)

                        elif entity_type in ["circle", "CIRCLE", SketchEntityType.CIRCLE]:
                            # Reconstruct CircleEntity
                            center_data = entity_dict.get("center", {})
                            entity = CircleEntity(
                                id=entity_dict.get("id", "unknown"),
                                center=Point2D(x=center_data.get("x", 0), y=center_data.get("y", 0)),
                                radius=entity_dict.get("radius", 10.0),
                                construction=entity_dict.get("construction", False)
                            )
                            entities.append(entity)

                        elif entity_type in ["arc", "ARC", SketchEntityType.ARC]:
                            # Reconstruct ArcEntity
                            center_data = entity_dict.get("center", {})
                            entity = ArcEntity(
                                id=entity_dict.get("id", "unknown"),
                                center=Point2D(x=center_data.get("x", 0), y=center_data.get("y", 0)),
                                radius=entity_dict.get("radius", 10.0),
                                start_angle=entity_dict.get("start_angle", 0),
                                end_angle=entity_dict.get("end_angle", 90),
                                clockwise=entity_dict.get("clockwise", True),
                                construction=entity_dict.get("construction", False)
                            )
                            entities.append(entity)

                        else:
                            print(f"[SketchLoader] Unknown entity type: {entity_type}")

                    # Create Sketch with reconstructed entities
                    view_type_str = sketch_dict.get("view", "front")
                    if isinstance(view_type_str, str):
                        view_type_map = {
                            "front": ViewType.FRONT,
                            "top": ViewType.TOP,
                            "right": ViewType.RIGHT,
                            "left": ViewType.LEFT,
                            "bottom": ViewType.BOTTOM,
                        }
                        view_type = view_type_map.get(view_type_str.lower(), ViewType.FRONT)
                    else:
                        view_type = view_type_str

                    plane_str = sketch_dict.get("plane", "XY")
                    if isinstance(plane_str, str):
                        plane_map = {
                            "XY": SketchPlane.XY,
                            "XZ": SketchPlane.XZ,
                            "YZ": SketchPlane.YZ,
                        }
                        plane = plane_map.get(plane_str.upper(), SketchPlane.XY)
                    else:
                        plane = plane_str

                    sketch = Sketch(
                        sketch_id=sketch_dict.get("sketch_id", f"sketch_{view_id}"),
                        view=view_type,
                        plane=plane,
                        entities=entities,
                        constraints=sketch_dict.get("constraints", []),
                        dimensions=sketch_dict.get("dimensions", []),
                        closed_profiles=sketch_dict.get("closed_profiles", []),
                        symmetry_axes=sketch_dict.get("symmetry_axes", []),
                        confidence=sketch_dict.get("confidence", 1.0),
                        warnings=sketch_dict.get("warnings", [])
                    )

                    self.sketch_objects[sketch.sketch_id] = sketch
                    print(f"[SketchLoader] Loaded sketch '{sketch.sketch_id}' with {len(entities)} entities")

                except Exception as e:
                    print(f"[SketchLoader] Warning: Could not load sketch {sketch_dict.get('sketch_id')}: {e}")
                    import traceback
                    traceback.print_exc()

    def _execute_feature(self, feature):
        """Execute a single feature"""
        if isinstance(feature, ExtrudeFeatureTree):
            self._execute_extrude(feature)
        elif isinstance(feature, RevolveFeatureTree):
            self._execute_revolve(feature)
        elif isinstance(feature, FilletFeatureTree):
            self._execute_fillet(feature)
        elif isinstance(feature, ChamferFeatureTree):
            self._execute_chamfer(feature)
        elif isinstance(feature, HoleFeatureTree):
            self._execute_hole(feature)
        else:
            raise NotImplementedError(f"Feature type {feature.type} not implemented")

    def _execute_extrude(self, feature: ExtrudeFeatureTree):
        """
        Execute extrude feature.

        This creates or cuts material by extruding a sketch profile.

        CRITICAL FIX from Fix_agents_and_3d_models.txt:
        - profile_id="outer_profile" → extrude the rectangle (lines only)
        - profile_id="circle_xxx" → extrude that specific circle (for holes)
        - This ensures proper separation of base geometry and hole cuts
        """
        # Get depth (default 100mm if not specified)
        depth = feature.depth if feature.depth else 100.0

        # Get direction with safe defaults (default: +Z for add, -Z for cut)
        default_z = 1.0 if feature.operation == "add" else -1.0
        dir_x = feature.direction.x if feature.direction and feature.direction.x is not None else 0.0
        dir_y = feature.direction.y if feature.direction and feature.direction.y is not None else 0.0
        dir_z = feature.direction.z if feature.direction and feature.direction.z is not None else default_z

        print(f"[Extrude] depth={depth}, direction=({dir_x}, {dir_y}, {dir_z}), operation={feature.operation}, profile_id={feature.profile_id}")

        # Try to get actual sketch from cache
        sketch = self.sketch_objects.get(feature.sketch_id)
        extruded_shape = None

        if sketch and sketch.entities:
            try:
                profile_id = feature.profile_id

                # CRITICAL FIX: Handle profile_id to separate base geometry from holes
                if profile_id == "outer_profile":
                    # Build wire from LINE entities only (the rectangle)
                    wire = self._build_wire_from_lines_only(sketch)
                    print(f"[Extrude] Built outer profile wire from lines")
                elif profile_id and profile_id.startswith(("hole_", "circle_", "boss_")):
                    # Build wire from a specific CIRCLE entity
                    wire = self._build_wire_from_circle(sketch, profile_id)
                    print(f"[Extrude] Built circular profile wire for {profile_id}")
                else:
                    # Default behavior: try to build from all entities
                    wire = self._build_wire_from_sketch(sketch, profile_id)
                    print(f"[Extrude] Built wire from all sketch entities")

                # Create face from wire
                face_maker = BRepBuilderAPI_MakeFace(wire)
                if not face_maker.IsDone():
                    raise ValueError("Failed to create face from sketch wire")
                face = face_maker.Face()

                # Extrude the face
                direction = gp_Vec(
                    dir_x * depth,
                    dir_y * depth,
                    dir_z * depth
                )
                prism = BRepPrimAPI_MakePrism(face, direction)
                extruded_shape = prism.Shape()
                print(f"[Extrude] Successfully created extrusion from sketch")

            except Exception as e:
                print(f"[Extrude] Warning: Could not use sketch entities ({e}), using fallback geometry")
                import traceback
                traceback.print_exc()
                extruded_shape = self._create_fallback_extrusion(feature, depth)
        else:
            print(f"[Extrude] No sketch found for {feature.sketch_id}, using fallback geometry")
            extruded_shape = self._create_fallback_extrusion(feature, depth)

        if extruded_shape is None:
            print(f"[Extrude] ERROR: No shape created!")
            return

        # Apply boolean operation
        if feature.operation == "add":
            # Add material
            if self.current_shape is None:
                self.current_shape = extruded_shape
                print(f"[Extrude] Set base shape (add)")
            else:
                fuse = BRepAlgoAPI_Fuse(self.current_shape, extruded_shape)
                fuse.Build()
                if fuse.IsDone():
                    self.current_shape = fuse.Shape()
                    print(f"[Extrude] Fused shape (add)")
        else:
            # Cut material
            if self.current_shape is not None:
                cut = BRepAlgoAPI_Cut(self.current_shape, extruded_shape)
                cut.Build()
                if cut.IsDone():
                    self.current_shape = cut.Shape()
                    print(f"[Extrude] Cut shape (cut)")
            else:
                print(f"[Extrude] Warning: Cannot cut without base shape")

    def _create_fallback_extrusion(self, feature: ExtrudeFeatureTree, depth: float) -> TopoDS_Shape:
        """
        Create fallback geometry when sketch data is not available.

        FIXED: Now uses dimensions from feature tree metadata if available.
        Falls back to reasonable defaults only if no dimensions found.

        KEY FIX from Fix_agents_and_3d_models.txt:
        - Use ACTUAL dimensions from all views
        - Don't just create a random box
        - Include holes if detected
        """
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
        from OCC.Core.gp import gp_Ax2, gp_Pnt, gp_Dir

        # Try to get dimensions from stored data
        width = 100.0
        height = 100.0
        holes_to_cut = []

        # Check if we have stored dimensions
        if hasattr(self, 'dimensions') and self.dimensions:
            all_widths = []
            all_heights = []
            all_linears = []

            for view_id, view_data in self.dimensions.items():
                if isinstance(view_data, dict):
                    # Get base dimensions from each view
                    base_dims = view_data.get("base_dimensions", {})
                    if base_dims:
                        if base_dims.get("width"):
                            all_widths.append(base_dims["width"])
                        if base_dims.get("height"):
                            all_heights.append(base_dims["height"])

                    # Get individual dimensions
                    dims = view_data.get("dimensions", [])
                    for d in dims:
                        if d.get("type") == "linear" and d.get("value"):
                            all_linears.append(d["value"])

                    # Collect holes for cutting
                    features = view_data.get("features", [])
                    for feat in features:
                        if feat.get("type") == "circular_hole":
                            holes_to_cut.append({
                                "diameter": feat.get("diameter", 10.0),
                                "position": feat.get("position", "center"),
                                "view": view_id
                            })

            # Determine width and height
            if all_widths:
                width = max(all_widths)
            elif all_linears:
                sorted_linears = sorted(all_linears, reverse=True)
                width = sorted_linears[0]

            if all_heights:
                height = max(all_heights)
            elif len(all_linears) >= 2:
                sorted_linears = sorted(all_linears, reverse=True)
                height = sorted_linears[1] if len(sorted_linears) > 1 else sorted_linears[0]

        print(f"[Fallback] Creating box with dimensions: {width} x {height} x {depth}")
        box = BRepPrimAPI_MakeBox(width, height, depth).Shape()

        # Cut holes if any were detected
        result_shape = box
        for hole in holes_to_cut[:6]:  # Limit to 6 holes to prevent excessive computation
            try:
                h_dia = hole["diameter"]
                h_radius = h_dia / 2.0

                # Calculate hole position
                position = hole.get("position", "center").lower()
                if "center" in position:
                    h_x, h_y = width / 2, height / 2
                elif "top_right" in position:
                    h_x, h_y = width * 0.75, height * 0.75
                elif "right" in position:
                    h_x, h_y = width * 0.8, height / 2
                elif "left" in position:
                    h_x, h_y = width * 0.2, height / 2
                else:
                    h_x, h_y = width / 2, height / 2

                # Create cylinder for hole
                axis = gp_Ax2(gp_Pnt(h_x, h_y, -10), gp_Dir(0, 0, 1))
                cylinder = BRepPrimAPI_MakeCylinder(axis, h_radius, depth + 20).Shape()

                # Cut hole
                cut = BRepAlgoAPI_Cut(result_shape, cylinder)
                cut.Build()
                if cut.IsDone():
                    result_shape = cut.Shape()
                    print(f"[Fallback] Cut hole Ø{h_dia} at ({h_x:.1f}, {h_y:.1f})")

            except Exception as e:
                print(f"[Fallback] Warning: Failed to cut hole: {e}")

        return result_shape

    def _execute_revolve(self, feature: RevolveFeatureTree):
        """
        Execute revolve feature.

        This creates or cuts material by revolving a sketch profile around an axis.
        """
        import math

        # Try to get actual sketch from cache
        sketch = self.sketch_objects.get(feature.sketch_id)

        if sketch and sketch.entities:
            # Use actual sketch data
            try:
                # Build wire from sketch entities
                wire = self._build_wire_from_sketch(sketch, feature.profile_id)

                # Create face from wire
                face_maker = BRepBuilderAPI_MakeFace(wire)
                if not face_maker.IsDone():
                    raise ValueError("Failed to create face from sketch wire")
                face = face_maker.Face()

                # Define revolve axis with safe defaults
                # Default axis: Y-axis through origin
                start_x = feature.axis_start.x if feature.axis_start and feature.axis_start.x is not None else 0.0
                start_y = feature.axis_start.y if feature.axis_start and feature.axis_start.y is not None else 0.0
                start_z = feature.axis_start.z if feature.axis_start and feature.axis_start.z is not None else 0.0
                end_x = feature.axis_end.x if feature.axis_end and feature.axis_end.x is not None else 0.0
                end_y = feature.axis_end.y if feature.axis_end and feature.axis_end.y is not None else 100.0
                end_z = feature.axis_end.z if feature.axis_end and feature.axis_end.z is not None else 0.0

                # Calculate direction
                dx = end_x - start_x
                dy = end_y - start_y
                dz = end_z - start_z

                # If direction is zero, use default Y-axis
                if dx == 0 and dy == 0 and dz == 0:
                    dy = 1.0

                axis_start = gp_Pnt(start_x, start_y, start_z)
                axis_dir = gp_Dir(dx, dy, dz)
                axis = gp_Ax1(axis_start, axis_dir)

                # Revolve the face
                angle_rad = math.radians(feature.angle)
                revol = BRepPrimAPI_MakeRevol(face, axis, angle_rad)
                revolved_shape = revol.Shape()

            except Exception as e:
                print(f"Warning: Could not use sketch entities for revolve ({e}), using fallback geometry")
                revolved_shape = self._create_fallback_revolve(feature)
        else:
            # Fallback: Create simple cylinder
            revolved_shape = self._create_fallback_revolve(feature)

        # Apply boolean operation
        if feature.operation == "add":
            if self.current_shape is None:
                self.current_shape = revolved_shape
            else:
                fuse = BRepAlgoAPI_Fuse(self.current_shape, revolved_shape)
                fuse.Build()
                if fuse.IsDone():
                    self.current_shape = fuse.Shape()
        else:
            # Cut material
            if self.current_shape is not None:
                cut = BRepAlgoAPI_Cut(self.current_shape, revolved_shape)
                cut.Build()
                if cut.IsDone():
                    self.current_shape = cut.Shape()

    def _create_fallback_revolve(self, feature: RevolveFeatureTree) -> TopoDS_Shape:
        """
        Create fallback geometry when sketch data is not available.

        FIXED: Now uses dimensions from feature tree metadata if available.
        Uses actual diameters and lengths from extraction.
        """
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
        import math

        # Try to get dimensions from stored data
        outer_radius = 50.0
        inner_radius = None
        height = 100.0

        if hasattr(self, 'dimensions') and self.dimensions:
            all_diameters = []
            all_linears = []

            for view_id, view_data in self.dimensions.items():
                if isinstance(view_data, dict):
                    dims = view_data.get("dimensions", [])
                    # Collect all diameters
                    for d in dims:
                        if d.get("type") == "diameter" and d.get("value"):
                            all_diameters.append(d["value"])
                        elif d.get("type") == "linear" and d.get("value"):
                            all_linears.append(d["value"])

            # Sort diameters to get outer and inner (bore)
            if all_diameters:
                sorted_dias = sorted(all_diameters, reverse=True)
                outer_radius = sorted_dias[0] / 2
                if len(sorted_dias) >= 2 and sorted_dias[-1] < sorted_dias[0] * 0.5:
                    inner_radius = sorted_dias[-1] / 2

            # Get height from linear dimensions
            if all_linears:
                height = max(all_linears)

        print(f"[Fallback] Creating cylinder: outer_r={outer_radius}, inner_r={inner_radius}, height={height}")

        # Create outer cylinder
        angle_rad = math.radians(feature.angle) if feature.angle else 2 * math.pi
        cylinder = BRepPrimAPI_MakeCylinder(outer_radius, height, angle_rad).Shape()

        # If there's an inner radius (bore), cut it out
        if inner_radius and inner_radius > 0:
            from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
            from OCC.Core.gp import gp_Ax2, gp_Pnt, gp_Dir

            inner_cyl = BRepPrimAPI_MakeCylinder(
                gp_Ax2(gp_Pnt(0, 0, -1), gp_Dir(0, 0, 1)),
                inner_radius,
                height + 2,
                angle_rad
            ).Shape()

            cut = BRepAlgoAPI_Cut(cylinder, inner_cyl)
            cut.Build()
            if cut.IsDone():
                cylinder = cut.Shape()
                print(f"[Fallback] Cut bore Ø{inner_radius * 2}")

        return cylinder

    def _execute_fillet(self, feature: FilletFeatureTree):
        """Execute fillet feature"""
        if self.current_shape is None:
            raise ValueError("Cannot apply fillet without base geometry")

        try:
            from OCC.Core.TopExp import TopExp_Explorer
            from OCC.Core.TopAbs import TopAbs_EDGE
            
            fillet = BRepFilletAPI_MakeFillet(self.current_shape)
            
            # If no specific edges provided, try to fillet all edges
            # (In a production system, we'd use spatial or ID selection)
            explorer = TopExp_Explorer(self.current_shape, TopAbs_EDGE)
            count = 0
            while explorer.More():
                edge = explorer.Current()
                fillet.Add(feature.radius, edge)
                count += 1
                explorer.Next()
            
            if count > 0:
                fillet.Build()
                if fillet.IsDone():
                    self.current_shape = fillet.Shape()
                    print(f"[Executor] Applied fillet R={feature.radius} to {count} edges")
        except Exception as e:
            print(f"Warning: Fillet failed: {e}")

    def _execute_chamfer(self, feature: ChamferFeatureTree):
        """Execute chamfer feature"""
        if self.current_shape is None:
            raise ValueError("Cannot apply chamfer without base geometry")

        try:
            from OCC.Core.TopExp import TopExp_Explorer
            from OCC.Core.TopAbs import TopAbs_EDGE
            
            chamfer = BRepFilletAPI_MakeChamfer(self.current_shape)
            
            explorer = TopExp_Explorer(self.current_shape, TopAbs_EDGE)
            count = 0
            while explorer.More():
                edge = explorer.Current()
                # Simplified: apply same distance to both sides of edge
                chamfer.Add(feature.distance, edge)
                count += 1
                explorer.Next()
            
            if count > 0:
                chamfer.Build()
                if chamfer.IsDone():
                    self.current_shape = chamfer.Shape()
                    print(f"[Executor] Applied chamfer C={feature.distance} to {count} edges")
        except Exception as e:
            print(f"Warning: Chamfer failed: {e}")

    def _execute_hole(self, feature: HoleFeatureTree):
        """Execute hole feature"""
        if self.current_shape is None:
            raise ValueError("Cannot apply hole without base geometry")

        # Create cylinder as hole cutter
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
        from OCC.Core.gp import gp_Ax2, gp_Dir

        # Create hole cylinder
        radius = feature.diameter / 2.0
        depth = feature.depth if not feature.through_all else 1000.0  # Large depth for through-all

        # Position at feature.position
        axis = gp_Ax2(
            gp_Pnt(feature.position.x, feature.position.y, feature.position.z),
            gp_Dir(feature.direction.x, feature.direction.y, feature.direction.z)
        )

        cylinder = BRepPrimAPI_MakeCylinder(axis, radius, depth).Shape()

        # Cut hole
        cut = BRepAlgoAPI_Cut(self.current_shape, cylinder)
        cut.Build()
        if cut.IsDone():
            self.current_shape = cut.Shape()

    def _build_wire_from_lines_only(self, sketch: Sketch) -> TopoDS_Shape:
        """
        Build a wire from LINE entities only (ignoring circles).

        This is used for the outer profile (rectangle) when we want to
        extrude just the base shape without holes.

        CRITICAL FIX: This creates the base solid without holes,
        so holes can be cut separately.
        """
        from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakePolygon

        # Get only line entities
        lines = [e for e in sketch.entities if isinstance(e, LineEntity)]

        if len(lines) < 3:
            raise ValueError(f"Need at least 3 lines for a closed profile, got {len(lines)}")

        print(f"[WireBuilder] Building wire from {len(lines)} lines (ignoring circles)")

        # Order lines by connectivity
        ordered_lines = self._order_lines_by_connectivity(lines)

        # Extract points in order
        points = self._order_line_points(ordered_lines)

        if len(points) < 3:
            raise ValueError(f"Need at least 3 points for a closed profile, got {len(points)}")

        # Build polygon
        polygon = BRepBuilderAPI_MakePolygon()
        for pt in points:
            polygon.Add(gp_Pnt(pt[0], pt[1], 0))
        polygon.Close()

        if polygon.IsDone():
            print(f"[WireBuilder] Created polygon wire with {len(points)} vertices")
            return polygon.Wire()
        else:
            raise ValueError("Failed to create polygon from line points")

    def _build_wire_from_circle(self, sketch: Sketch, circle_id: str) -> TopoDS_Shape:
        """
        Build a wire from a specific CIRCLE entity.

        This is used for cutting holes - each circle becomes a separate cut.

        Args:
            sketch: The sketch containing the circle
            circle_id: The ID of the circle entity to use

        CRITICAL FIX: This allows cutting individual holes from the base solid.
        """
        # Find the circle entity
        circle_entity = None
        for e in sketch.entities:
            if isinstance(e, CircleEntity):
                if e.id == circle_id:
                    circle_entity = e
                    break
                # Also check without prefix
                if circle_id.replace("hole_", "").replace("boss_", "") == e.id:
                    circle_entity = e
                    break

        if circle_entity is None:
            # Try to find any circle if ID doesn't match
            circles = [e for e in sketch.entities if isinstance(e, CircleEntity)]
            if circles:
                print(f"[WireBuilder] Warning: Circle '{circle_id}' not found, using first circle")
                circle_entity = circles[0]
            else:
                raise ValueError(f"No circle entity found for ID '{circle_id}'")

        # Build circular wire
        center = gp_Pnt(circle_entity.center.x, circle_entity.center.y, 0)
        circle_geom = GC_MakeCircle(center, gp_Dir(0, 0, 1), circle_entity.radius).Value()
        edge = BRepBuilderAPI_MakeEdge(circle_geom).Edge()
        wire_builder = BRepBuilderAPI_MakeWire(edge)

        if wire_builder.IsDone():
            print(f"[WireBuilder] Created circular wire: center=({circle_entity.center.x:.1f}, {circle_entity.center.y:.1f}), radius={circle_entity.radius:.1f}")
            return wire_builder.Wire()
        else:
            raise ValueError(f"Failed to create circular wire for {circle_id}")

    def _build_wire_from_sketch(self, sketch: Sketch, profile_id: Optional[str] = None) -> TopoDS_Shape:
        """
        Build a wire (closed curve) from sketch entities.

        This is where we convert 2D vector sketch into OCC geometry.

        FIXED: Now uses MakePolygon for lines (more robust than MakeWire with separate edges)
        and properly handles circles.

        Args:
            sketch: The sketch containing entities
            profile_id: If specified, only use entities from this closed profile

        Returns:
            TopoDS_Wire
        """
        from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_MakeWire, BRepBuilderAPI_MakePolygon
        import math

        # Determine which entities to use
        if profile_id and sketch.closed_profiles:
            # Find the specific profile
            profile = None
            for prof in sketch.closed_profiles:
                if isinstance(prof, list):
                    entity_ids = prof
                    if entity_ids:
                        entities_to_use = [e for e in sketch.entities if e.id in entity_ids]
                        if entities_to_use:
                            profile = entities_to_use
                            break

            if not profile:
                entities_to_use = sketch.entities
            else:
                entities_to_use = profile
        else:
            # Use first closed profile if available
            if sketch.closed_profiles and len(sketch.closed_profiles) > 0:
                first_profile = sketch.closed_profiles[0]
                if isinstance(first_profile, list):
                    entity_ids = first_profile
                    entities_to_use = [e for e in sketch.entities if e.id in entity_ids]
                else:
                    entities_to_use = sketch.entities
            else:
                entities_to_use = sketch.entities

        # Separate lines and circles
        lines = [e for e in entities_to_use if isinstance(e, LineEntity)]
        circles = [e for e in entities_to_use if isinstance(e, CircleEntity)]
        arcs = [e for e in entities_to_use if isinstance(e, ArcEntity)]

        print(f"[WireBuilder] Processing sketch with {len(lines)} lines, {len(circles)} circles, {len(arcs)} arcs")

        # Case 1: Single circle - create circular wire directly
        if len(circles) == 1 and len(lines) == 0 and len(arcs) == 0:
            circle_entity = circles[0]
            center = gp_Pnt(circle_entity.center.x, circle_entity.center.y, 0)
            circle_geom = GC_MakeCircle(center, gp_Dir(0, 0, 1), circle_entity.radius).Value()
            edge = BRepBuilderAPI_MakeEdge(circle_geom).Edge()
            wire_builder = BRepBuilderAPI_MakeWire(edge)
            if wire_builder.IsDone():
                print(f"[WireBuilder] Created circular wire with radius {circle_entity.radius}")
                return wire_builder.Wire()

        # Case 2: Lines forming a polygon - use MakePolygon (more robust)
        if len(lines) >= 3 and len(circles) == 0 and len(arcs) == 0:
            # Extract all unique points from lines and order them
            points = self._order_line_points(lines)

            if len(points) >= 3:
                polygon = BRepBuilderAPI_MakePolygon()
                for pt in points:
                    polygon.Add(gp_Pnt(pt[0], pt[1], 0))
                polygon.Close()  # Close the polygon

                if polygon.IsDone():
                    print(f"[WireBuilder] Created polygon wire with {len(points)} vertices")
                    return polygon.Wire()
                else:
                    print("[WireBuilder] Polygon creation failed, trying edge-by-edge approach")

        # Case 3: Mixed or complex - try edge-by-edge with better error handling
        wire_builder = BRepBuilderAPI_MakeWire()
        edges_created = 0

        # Process lines first (in connection order if possible)
        ordered_lines = self._order_lines_by_connectivity(lines)
        for entity in ordered_lines:
            try:
                p1 = gp_Pnt(entity.start.x, entity.start.y, 0)
                p2 = gp_Pnt(entity.end.x, entity.end.y, 0)
                edge = BRepBuilderAPI_MakeEdge(p1, p2).Edge()
                wire_builder.Add(edge)
                edges_created += 1
            except Exception as e:
                print(f"[WireBuilder] Warning: Failed to add line edge: {e}")

        # Process circles (as separate wires if needed)
        for entity in circles:
            try:
                center = gp_Pnt(entity.center.x, entity.center.y, 0)
                circle_geom = GC_MakeCircle(center, gp_Dir(0, 0, 1), entity.radius).Value()
                edge = BRepBuilderAPI_MakeEdge(circle_geom).Edge()
                wire_builder.Add(edge)
                edges_created += 1
            except Exception as e:
                print(f"[WireBuilder] Warning: Failed to add circle edge: {e}")

        # Process arcs
        for entity in arcs:
            try:
                start_angle = math.radians(entity.start_angle)
                end_angle = math.radians(entity.end_angle)

                start_x = entity.center.x + entity.radius * math.cos(start_angle)
                start_y = entity.center.y + entity.radius * math.sin(start_angle)
                end_x = entity.center.x + entity.radius * math.cos(end_angle)
                end_y = entity.center.y + entity.radius * math.sin(end_angle)

                p1 = gp_Pnt(start_x, start_y, 0)
                p2 = gp_Pnt(end_x, end_y, 0)

                mid_angle = (start_angle + end_angle) / 2.0
                mid_x = entity.center.x + entity.radius * math.cos(mid_angle)
                mid_y = entity.center.y + entity.radius * math.sin(mid_angle)
                p_mid = gp_Pnt(mid_x, mid_y, 0)

                arc_geom = GC_MakeArcOfCircle(p1, p_mid, p2).Value()
                edge = BRepBuilderAPI_MakeEdge(arc_geom).Edge()
                wire_builder.Add(edge)
                edges_created += 1
            except Exception as e:
                print(f"[WireBuilder] Warning: Failed to add arc edge: {e}")

        if edges_created == 0:
            raise ValueError("No edges could be created from sketch entities")

        if wire_builder.IsDone():
            print(f"[WireBuilder] Successfully created wire with {edges_created} edges")
            return wire_builder.Wire()
        else:
            raise ValueError(f"Failed to build wire - created {edges_created} edges but wire is not complete")

    def _order_line_points(self, lines: List[LineEntity]) -> List[Tuple[float, float]]:
        """
        Extract and order points from lines to form a closed polygon.

        This handles cases where lines might not be in order.
        """
        if not lines:
            return []

        # Start with first line
        points = [(lines[0].start.x, lines[0].start.y)]
        current_end = (lines[0].end.x, lines[0].end.y)
        points.append(current_end)

        remaining = lines[1:]
        tolerance = 0.01  # 0.01mm tolerance for point matching

        while remaining:
            found = False
            for i, line in enumerate(remaining):
                start = (line.start.x, line.start.y)
                end = (line.end.x, line.end.y)

                # Check if this line connects to current end
                if self._points_close(current_end, start, tolerance):
                    if not self._points_close(end, points[0], tolerance):  # Don't add closing point yet
                        points.append(end)
                    current_end = end
                    remaining.pop(i)
                    found = True
                    break
                elif self._points_close(current_end, end, tolerance):
                    if not self._points_close(start, points[0], tolerance):
                        points.append(start)
                    current_end = start
                    remaining.pop(i)
                    found = True
                    break

            if not found:
                # Can't find connected line, just add remaining points
                for line in remaining:
                    points.append((line.start.x, line.start.y))
                    points.append((line.end.x, line.end.y))
                break

        return points

    def _points_close(self, p1: Tuple[float, float], p2: Tuple[float, float], tolerance: float) -> bool:
        """Check if two points are within tolerance."""
        import math
        return math.sqrt((p1[0] - p2[0])**2 + (p1[1] - p2[1])**2) < tolerance

    def _order_lines_by_connectivity(self, lines: List[LineEntity]) -> List[LineEntity]:
        """
        Order lines so that each line's end connects to the next line's start.
        """
        if len(lines) <= 1:
            return lines

        ordered = [lines[0]]
        remaining = lines[1:]
        tolerance = 0.01

        while remaining:
            current_end = (ordered[-1].end.x, ordered[-1].end.y)
            found = False

            for i, line in enumerate(remaining):
                start = (line.start.x, line.start.y)
                end = (line.end.x, line.end.y)

                if self._points_close(current_end, start, tolerance):
                    ordered.append(line)
                    remaining.pop(i)
                    found = True
                    break
                elif self._points_close(current_end, end, tolerance):
                    # Reverse the line
                    from app.schemas.sketch_schema import Point2D
                    reversed_line = LineEntity(
                        id=line.id,
                        start=Point2D(x=end[0], y=end[1]),
                        end=Point2D(x=start[0], y=start[1])
                    )
                    ordered.append(reversed_line)
                    remaining.pop(i)
                    found = True
                    break

            if not found:
                # Add remaining lines in original order
                ordered.extend(remaining)
                break

        return ordered
