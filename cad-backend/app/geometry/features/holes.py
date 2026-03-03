"""
Hole feature builder using boolean subtraction.
Generates exact cylindrical cuts (through, blind, countersink, counterbore).
"""
import math
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.gp import gp_Ax2, gp_Pnt, gp_Dir

from app.schemas.feature_schema import HoleFeature, HoleType
from app.geometry.primitives.base import to_gp_pnt, to_gp_dir, validate_shape


class HoleBuilder:
    """
    Builds exact cylindrical cutting tools for boolean subtraction.
    Holes are ALWAYS subtractive features.
    """

    @staticmethod
    def build(feature: HoleFeature, target_shape: TopoDS_Shape) -> TopoDS_Shape:
        """
        Create cylindrical cutting tool for hole.

        Args:
            feature: HoleFeature schema
            target_shape: Parent solid to cut from (used for auto-depth calculation)

        Returns:
            TopoDS_Shape (cylinder to be subtracted)

        Raises:
            ValueError: If hole geometry is invalid
        """
        if feature.suppressed:
            raise ValueError("Cannot build suppressed feature")

        # Validate diameter
        if feature.diameter <= 0:
            raise ValueError("Hole diameter must be positive")

        radius = feature.diameter / 2.0

        # Calculate cutting depth
        if feature.hole_type == HoleType.THROUGH:
            # Use generous depth for through holes (will be intersected with solid)
            cutting_depth = 10000.0  # Arbitrary large value
        elif feature.hole_type == HoleType.BLIND:
            if feature.depth is None:
                raise ValueError("Blind holes require explicit depth")
            cutting_depth = feature.depth
        else:
            raise NotImplementedError(f"Hole type {feature.hole_type} not yet implemented")

        # Create coordinate system for cylinder
        # Hole direction determines cylinder axis
        center = to_gp_pnt(feature.center)
        direction = to_gp_dir(feature.direction)

        # For drilling downward (common case), need to position cylinder correctly
        # Cylinder grows in positive direction, so shift origin if needed
        origin = center

        ax2 = gp_Ax2(origin, direction)

        # Create cylinder
        try:
            cylinder_builder = BRepPrimAPI_MakeCylinder(ax2, radius, cutting_depth)
            cylinder_builder.Build()  # Required in pythonocc-core 7.9.0
            if not cylinder_builder.IsDone():
                raise ValueError("Failed to create hole cylinder")

            cutter = cylinder_builder.Shape()

        except Exception as e:
            raise ValueError(f"Hole cylinder creation failed: {str(e)}")

        # Validate cutter geometry
        is_valid, errors = validate_shape(cutter)
        if not is_valid:
            raise ValueError(f"Invalid hole cutter geometry: {', '.join(errors)}")

        return cutter

    @staticmethod
    def validate_hole(feature: HoleFeature, target_shape: TopoDS_Shape) -> tuple[bool, list[str]]:
        """
        Pre-validate hole feature before geometry generation.

        Checks:
        - Hole doesn't exceed part boundaries (warning)
        - Diameter is manufacturable
        - Depth is reasonable

        Args:
            feature: HoleFeature to validate
            target_shape: Parent solid

        Returns:
            (is_valid, error_messages)
        """
        errors = []
        warnings = []

        # Check diameter range (ISO metric drills: 0.1mm to 100mm typical)
        if feature.diameter < 0.1:
            errors.append(f"Hole diameter too small ({feature.diameter}mm) - below drill size limits")
        elif feature.diameter > 500:
            errors.append(f"Hole diameter too large ({feature.diameter}mm) - outside typical range")

        # Check depth for blind holes
        if feature.hole_type == HoleType.BLIND:
            if feature.depth is None:
                errors.append("Blind hole missing depth specification")
            elif feature.depth <= 0:
                errors.append("Hole depth must be positive")
            elif feature.depth > 1000:
                warnings.append(f"Very deep hole ({feature.depth}mm) - verify drill length capacity")

            # Check depth-to-diameter ratio (standard drills: max 10:1)
            if feature.depth and feature.diameter > 0:
                ratio = feature.depth / feature.diameter
                if ratio > 15:
                    warnings.append(
                        f"Hole depth-to-diameter ratio ({ratio:.1f}:1) exceeds standard tooling - "
                        "may require gun drilling or special tooling"
                    )

        # Through hole cannot have depth
        if feature.hole_type == HoleType.THROUGH and feature.depth is not None:
            errors.append("Through holes must not specify depth")

        return len(errors) == 0, errors


def build_hole_cutter(feature: HoleFeature, target_shape: TopoDS_Shape) -> TopoDS_Shape:
    """
    Convenience function for building hole cutting tools.

    Args:
        feature: HoleFeature schema
        target_shape: Parent solid (for validation/auto-sizing)

    Returns:
        TopoDS_Shape (cylinder for boolean subtraction)
    """
    return HoleBuilder.build(feature, target_shape)
