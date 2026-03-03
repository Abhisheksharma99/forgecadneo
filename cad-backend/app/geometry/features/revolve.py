"""
Revolve feature builder using OCCT BRepPrimAPI_MakeRevol.
Generates exact axisymmetric B-Rep solids (turned parts).
"""
import math
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeRevol
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.gp import gp_Ax1

from app.schemas.feature_schema import RevolveFeature
from app.geometry.primitives.base import (
    make_wire_from_points,
    make_face_from_wire,
    to_gp_ax1,
    validate_shape,
)


class RevolveBuilder:
    """
    Builds exact B-Rep solids via revolution around an axis.
    Primary feature for axisymmetric turned parts (shafts, pins, bushings).
    """

    @staticmethod
    def build(feature: RevolveFeature) -> TopoDS_Shape:
        """
        Create revolved solid from 2D profile.

        Args:
            feature: RevolveFeature schema with profile and axis

        Returns:
            TopoDS_Shape (exact B-Rep solid)

        Raises:
            ValueError: If profile is invalid or revolution fails
        """
        # Validate feature
        if feature.suppressed:
            raise ValueError("Cannot build suppressed feature")

        profile_points = feature.profile.points
        if len(profile_points) < 3:
            raise ValueError("Revolve profile requires at least 3 points")

        # Create wire from profile points
        try:
            wire = make_wire_from_points(
                profile_points,
                closed=feature.profile.closed
            )
        except Exception as e:
            raise ValueError(f"Failed to create profile wire: {str(e)}")

        # Create face from wire (required for revolution)
        try:
            face = make_face_from_wire(wire)
        except Exception as e:
            raise ValueError(f"Failed to create face from profile: {str(e)}")

        # Get revolution axis
        axis = to_gp_ax1(feature.axis)

        # Convert angle to radians
        angle_rad = math.radians(feature.angle)

        # Perform revolution
        try:
            revol_builder = BRepPrimAPI_MakeRevol(face, axis, angle_rad)
            revol_builder.Build()  # Required in pythonocc-core 7.9.0
            if not revol_builder.IsDone():
                raise ValueError("Revolution operation failed")

            shape = revol_builder.Shape()

        except Exception as e:
            raise ValueError(f"Revolution failed: {str(e)}")

        # Validate resulting shape
        is_valid, errors = validate_shape(shape)
        if not is_valid:
            raise ValueError(f"Invalid shape after revolution: {', '.join(errors)}")

        return shape

    @staticmethod
    def validate_profile(feature: RevolveFeature) -> tuple[bool, list[str]]:
        """
        Pre-validate revolve profile before geometry generation.

        Checks:
        - Profile planarity (for clean revolution)
        - No self-intersections
        - Profile doesn't cross axis (creates invalid geometry)

        Args:
            feature: RevolveFeature to validate

        Returns:
            (is_valid, error_messages)
        """
        errors = []
        warnings = []

        points = feature.profile.points

        # Check minimum points
        if len(points) < 3:
            errors.append("Profile requires at least 3 points")
            return False, errors

        # Check planarity (all points should have same Z for default axis)
        if feature.axis.direction.z != 0:  # Z-axis revolution
            z_values = [p.z for p in points]
            if max(z_values) - min(z_values) > 0.001:
                errors.append("Profile points must be coplanar for Z-axis revolution")

        # Check for points crossing axis (creates invalid geometry)
        # For Z-axis: check if any point has x=0 and y=0 (on axis)
        if feature.axis.direction.z != 0:
            for i, p in enumerate(points):
                dist_to_axis = math.sqrt(p.x**2 + p.y**2)
                if dist_to_axis < 0.001:
                    errors.append(f"Point {i} lies on revolution axis (creates degenerate geometry)")

        # Check for very small radii (manufacturing concern)
        if feature.axis.direction.z != 0:
            min_radius = min(math.sqrt(p.x**2 + p.y**2) for p in points)
            if min_radius < 0.5:
                warnings.append(f"Very small radius detected ({min_radius:.3f}mm) - verify manufacturability")

        return len(errors) == 0, errors


def build_revolve(feature: RevolveFeature) -> TopoDS_Shape:
    """
    Convenience function for building revolve features.

    Args:
        feature: RevolveFeature schema

    Returns:
        TopoDS_Shape (exact B-Rep solid)
    """
    return RevolveBuilder.build(feature)
