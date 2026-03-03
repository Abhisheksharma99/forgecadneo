"""
Parametric Skeleton Generator - STEP 4 in the correct pipeline

This generates a PARAMETRIC SKELETON, NOT a finished part.

What it creates:
- Base block or cylinder (depending on part type)
- Primary bore (if applicable)
- Symmetry planes
- Reference faces

What it does NOT create:
- Final features (holes, slots)
- Finishing features (chamfers, fillets)
- Complex geometry

This is a SCAFFOLD for user editing, following SolidWorks-style workflow.

CRITICAL: This is 100% deterministic pythonOCC code. NO AI.
"""
from typing import Dict, List, Any, Optional
from dataclasses import dataclass
from enum import Enum

try:
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
    from OCC.Core.gp import gp_Pnt, gp_Ax2, gp_Dir, gp_Vec
    from OCC.Core.TopoDS import TopoDS_Shape
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform
    from OCC.Core.gp import gp_Trsf
    HAS_OCCT = True
except ImportError:
    HAS_OCCT = False
    print("⚠️ WARNING: pythonOCC not installed - skeleton generation will fail")


class SkeletonType(str, Enum):
    """Types of parametric skeletons"""
    REVOLVED_SHAFT = "revolved_shaft"  # Cylinder + optional bore
    RECTANGULAR_BLOCK = "rectangular_block"  # Box
    CYLINDRICAL_BLOCK = "cylindrical_block"  # Short cylinder


@dataclass
class SkeletonParameters:
    """Parameters defining the skeleton"""
    skeleton_type: SkeletonType

    # For revolved shaft
    diameter: Optional[float] = None
    length: Optional[float] = None
    bore_diameter: Optional[float] = None

    # For rectangular block
    width: Optional[float] = None
    height: Optional[float] = None
    depth: Optional[float] = None

    # Common
    material: str = "Steel"
    units: str = "mm"


class ParametricSkeletonGenerator:
    """
    Generates parametric skeletons for CAD parts.

    This is the FIRST geometry generation step.
    It creates simple, editable base geometry.
    """

    def __init__(self):
        if not HAS_OCCT:
            raise RuntimeError(
                "pythonOCC not installed. Install with: "
                "conda install -c conda-forge pythonocc-core"
            )

    def generate_skeleton(
        self,
        dimensions: Dict[str, Any],
        part_name: str = "skeleton",
        material: str = "Steel",
        metadata: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Generate a parametric skeleton from extracted dimensions.

        Args:
            dimensions: Dimension data from extraction phase
            part_name: Name for the part
            material: Material specification
            metadata: Additional metadata (classification, etc.)

        Returns:
            Dict with:
            - shape: TopoDS_Shape (the skeleton)
            - parameters: Editable parameters
            - available_operations: What can be done next
        """
        try:
            # Determine skeleton type from metadata
            skeleton_type = self._determine_skeleton_type(dimensions, metadata)
            print(f"DEBUG: Skeleton type determined: {skeleton_type}")

            # Extract key dimensions
            params = self._extract_skeleton_parameters(
                dimensions,
                skeleton_type,
                material
            )
            print(f"DEBUG: Extracted parameters: {params}")

            # Generate base shape
            shape = self._create_base_shape(params)
            print(f"DEBUG: Base shape created successfully")

            # Add features (holes, pockets) if metadata provides them
            if metadata and "parameters" in metadata:
                print(f"DEBUG: Adding features from metadata: {metadata['parameters'].keys()}")
                shape = self._add_features(shape, metadata["parameters"], skeleton_type)

            # Define available operations
            available_ops = self._get_available_operations(skeleton_type)

            return {
                "shape": shape,
                "skeleton_type": skeleton_type.value,
                "parameters": params.__dict__,
                "available_operations": available_ops,
                "part_name": part_name,
                "material": material
            }

        except Exception as e:
            # Provide detailed error information
            import traceback
            error_details = traceback.format_exc()
            print(f"ERROR in generate_skeleton: {error_details}")
            print(f"DEBUG: dimensions = {dimensions}")
            print(f"DEBUG: metadata = {metadata}")
            raise ValueError(f"Failed to generate skeleton: {str(e)}\nSee logs for details")

    def _determine_skeleton_type(
        self,
        dimensions: Dict[str, Any],
        metadata: Optional[Dict[str, Any]]
    ) -> SkeletonType:
        """
        Determine skeleton type from dimensions and classification.

        This uses simple heuristics:
        - Many diameter symbols → revolved shaft
        - Mostly linear dimensions → rectangular block
        """
        if metadata and "part_type" in metadata:
            part_type = metadata["part_type"]
            if "shaft" in part_type.lower() or "revolved" in part_type.lower():
                return SkeletonType.REVOLVED_SHAFT
            elif "block" in part_type.lower() or "machined" in part_type.lower():
                return SkeletonType.RECTANGULAR_BLOCK

        # Heuristic: count diameter vs linear dimensions
        all_dims = []
        for view_dims in dimensions.values():
            if isinstance(view_dims, dict):
                all_dims.extend(view_dims.get("dimensions", []))

        # If no dimensions found, default to rectangular block
        if not all_dims:
            return SkeletonType.RECTANGULAR_BLOCK

        diameter_count = sum(1 for d in all_dims if d.get("type") == "diameter")
        linear_count = sum(1 for d in all_dims if d.get("type") == "linear")

        # If we have ANY diameters, treat as revolved shaft
        if diameter_count > 0:
            return SkeletonType.REVOLVED_SHAFT
        else:
            return SkeletonType.RECTANGULAR_BLOCK

    def _extract_skeleton_parameters(
        self,
        dimensions: Dict[str, Any],
        skeleton_type: SkeletonType,
        material: str
    ) -> SkeletonParameters:
        """
        Extract skeleton parameters from dimension data.

        This uses simple heuristics to find primary dimensions:
        - Largest diameter → shaft diameter
        - Largest linear → overall length
        - Smallest diameter (if present) → bore
        """
        all_dims = []
        for view_dims in dimensions.values():
            if isinstance(view_dims, dict):
                all_dims.extend(view_dims.get("dimensions", []))

        if skeleton_type == SkeletonType.REVOLVED_SHAFT:
            # Find diameters and lengths
            diameters = [d for d in all_dims if d.get("type") == "diameter"]
            lengths = [d for d in all_dims if d.get("type") == "linear"]

            # Extract diameter values, filtering out None/0
            diameter_values = [d.get("value") for d in diameters if d.get("value")]

            # Largest diameter is likely the shaft OD
            if diameter_values:
                diameter = max(diameter_values)
            else:
                print("Warning: No diameter dimensions found, using default 50.0mm")
                diameter = 50.0

            # Extract length values, filtering out None/0
            length_values = [l.get("value") for l in lengths if l.get("value")]

            # Longest dimension is likely overall length
            if length_values:
                length = max(length_values)
            else:
                print("Warning: No length dimensions found, using default 100.0mm")
                length = 100.0

            # Check for bore (smaller diameter)
            bore_diameter = None
            if len(diameter_values) >= 2:
                sorted_diams = sorted(diameter_values)
                if sorted_diams[0] < diameter * 0.5:  # Likely a bore
                    bore_diameter = sorted_diams[0]

            return SkeletonParameters(
                skeleton_type=skeleton_type,
                diameter=diameter,
                length=length,
                bore_diameter=bore_diameter,
                material=material
            )

        else:  # RECTANGULAR_BLOCK
            # Find three largest linear dimensions
            linear_values = [d.get("value") for d in all_dims if d.get("type") == "linear" and d.get("value")]
            linear_values.sort(reverse=True)

            if len(linear_values) == 0:
                print("Warning: No linear dimensions found, using defaults")
                width = 100.0
                height = 50.0
                depth = 25.0
            else:
                width = linear_values[0] if len(linear_values) > 0 else 100.0
                height = linear_values[1] if len(linear_values) > 1 else 50.0
                depth = linear_values[2] if len(linear_values) > 2 else 25.0

            return SkeletonParameters(
                skeleton_type=skeleton_type,
                width=width,
                height=height,
                depth=depth,
                material=material
            )

    def _create_base_shape(self, params: SkeletonParameters) -> TopoDS_Shape:
        """
        Create the base shape using pythonOCC primitives.

        This is 100% deterministic - no AI involvement.
        """
        if params.skeleton_type == SkeletonType.REVOLVED_SHAFT:
            # Create cylinder with None checks
            if params.diameter is None:
                raise ValueError("Cannot create revolved shaft: diameter is None")
            if params.length is None:
                raise ValueError("Cannot create revolved shaft: length is None")

            radius = params.diameter / 2.0
            axis = gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1))
            cylinder = BRepPrimAPI_MakeCylinder(axis, radius, params.length).Shape()

            # If bore exists, create inner cylinder and subtract
            if params.bore_diameter:
                bore_radius = params.bore_diameter / 2.0
                bore = BRepPrimAPI_MakeCylinder(
                    axis,
                    bore_radius,
                    params.length
                ).Shape()

                # Boolean cut (bore from cylinder)
                from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
                result = BRepAlgoAPI_Cut(cylinder, bore).Shape()
                return result

            return cylinder

        elif params.skeleton_type == SkeletonType.RECTANGULAR_BLOCK:
            # Create box centered at origin with None checks
            if params.width is None:
                raise ValueError("Cannot create rectangular block: width is None")
            if params.height is None:
                raise ValueError("Cannot create rectangular block: height is None")
            if params.depth is None:
                raise ValueError("Cannot create rectangular block: depth is None")

            box = BRepPrimAPI_MakeBox(
                gp_Pnt(-params.width/2, -params.height/2, -params.depth/2),
                params.width,
                params.height,
                params.depth
            ).Shape()
            return box

        else:
            raise ValueError(f"Unknown skeleton type: {params.skeleton_type}")

    def _add_features(
        self,
        base_shape: TopoDS_Shape,
        parameters: Dict[str, Any],
        skeleton_type: SkeletonType
    ) -> TopoDS_Shape:
        """
        Add features (holes, pockets) to the base shape using boolean operations.

        This processes the 'holes' list from the interpreter.
        """
        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut

        shape = base_shape
        holes = parameters.get("holes", [])

        if not holes:
            return shape

        for hole in holes:
            hole_type = hole.get("type")

            if hole_type == "circular_hole":
                # Extract hole parameters with None checks
                diameter = hole.get("diameter")
                if diameter is None:
                    print(f"Warning: Hole missing diameter, skipping")
                    continue

                radius = diameter / 2.0

                # Position (look for center or explicit coordinates)
                pos_type = hole.get("position", "")
                if pos_type == "center":
                    x_pos = parameters.get("width", 0.0) / 2.0
                    y_pos = parameters.get("height", 0.0) / 2.0
                else:
                    x_pos = hole.get("distance_from_left_edge", 0.0)
                    y_pos = hole.get("distance_from_top_edge", 0.0)

                # For rectangular blocks, adjust position relative to box center
                if skeleton_type == SkeletonType.RECTANGULAR_BLOCK:
                    # Get dimensions with None checks
                    width = parameters.get("width")
                    height = parameters.get("height")
                    depth = parameters.get("depth")

                    # Validate all required dimensions exist
                    if width is None or height is None or depth is None:
                        print(f"Warning: Block dimensions missing (width={width}, height={height}, depth={depth}), skipping hole")
                        continue

                    # Convert from corner coordinates to center coordinates
                    x_center = x_pos - (width / 2.0)
                    y_center = (height / 2.0) - y_pos  # Y is inverted in drawings

                    # Create hole as cylinder through the entire depth
                    try:
                        hole_axis = gp_Ax2(
                            gp_Pnt(x_center, y_center, -depth/2.0 - 1),  # Start below bottom
                            gp_Dir(0, 0, 1)  # Point upward through Z axis
                        )
                        hole_cylinder = BRepPrimAPI_MakeCylinder(
                            hole_axis,
                            radius,
                            depth + 2  # Extra length to ensure clean cut
                        ).Shape()

                        # Boolean cut
                        shape = BRepAlgoAPI_Cut(shape, hole_cylinder).Shape()
                    except Exception as e:
                        print(f"Warning: Failed to create hole - {e}")

        # Add Bosses (extrusions on top)
        bosses = parameters.get("bosses", [])
        for boss in bosses:
            radius = boss.get("radius")
            if not radius:
                diameter = boss.get("diameter")
                if diameter:
                    radius = diameter / 2.0
            
            if not radius:
                print("Warning: Boss missing radius/diameter, skipping")
                continue
            
            # Default boss height if not specified
            boss_height = boss.get("height", 20.0)
            
            # Position
            pos_type = boss.get("position", "")
            if pos_type == "center":
                x_pos = parameters.get("width", 0.0) / 2.0
                y_pos = parameters.get("height", 0.0) / 2.0
            else:
                x_pos = boss.get("distance_from_left_edge", 0.0)
                y_pos = boss.get("distance_from_top_edge", 0.0)

            if skeleton_type == SkeletonType.RECTANGULAR_BLOCK:
                width = parameters.get("width")
                height = parameters.get("height")
                depth = parameters.get("depth")
                
                if width and height and depth:
                    x_center = x_pos - (width / 2.0)
                    y_center = (height / 2.0) - y_pos
                    
                    try:
                        # Create boss on top face
                        boss_axis = gp_Ax2(
                            gp_Pnt(x_center, y_center, depth/2.0),
                            gp_Dir(0, 0, 1)
                        )
                        boss_cylinder = BRepPrimAPI_MakeCylinder(boss_axis, radius, boss_height).Shape()
                        
                        from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Fuse
                        shape = BRepAlgoAPI_Fuse(shape, boss_cylinder).Shape()
                    except Exception as e:
                        print(f"Warning: Failed to create boss - {e}")

        # Add Fillets (simplified)
        fillets = parameters.get("fillets", [])
        if fillets:
            from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeFillet
            from OCC.Core.TopExp import TopExp_Explorer
            from OCC.Core.TopAbs import TopAbs_EDGE
            
            for fillet in fillets:
                radius = fillet.get("radius")
                if not radius:
                    continue
                
                try:
                    mkFillet = BRepFilletAPI_MakeFillet(shape)
                    # For simple block, we might want to fillet vertical edges or all edges
                    # Here we just try to fillet ALL edges for now as a simple fallback
                    # In a real system, we'd use edge_indices or spatial selection
                    explorer = TopExp_Explorer(shape, TopAbs_EDGE)
                    while explorer.More():
                        edge = explorer.Current()
                        mkFillet.Add(radius, edge)
                        explorer.Next()
                    
                    if mkFillet.IsDone():
                        shape = mkFillet.Shape()
                except Exception as e:
                    print(f"Warning: Failed to apply fillets - {e}")

        return shape

    def _get_available_operations(self, skeleton_type: SkeletonType) -> List[Dict[str, str]]:
        """
        Get list of operations available for this skeleton type.

        These are what the user can do in STEP 5 (parametric editing).
        """
        common_ops = [
            {
                "type": "chamfer",
                "description": "Add chamfer to edges",
                "parameters": ["distance", "angle", "edge_indices"]
            },
            {
                "type": "fillet",
                "description": "Add fillet/radius to edges",
                "parameters": ["radius", "edge_indices"]
            },
            {
                "type": "boolean_cut",
                "description": "Cut geometry (holes, slots, pockets)",
                "parameters": ["tool_shape", "position"]
            }
        ]

        if skeleton_type == SkeletonType.REVOLVED_SHAFT:
            common_ops.append({
                "type": "taper",
                "description": "Add conical taper",
                "parameters": ["angle", "length", "position"]
            })

        return common_ops
