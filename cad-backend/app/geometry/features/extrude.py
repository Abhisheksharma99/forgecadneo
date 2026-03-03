"""
Extrude feature builder using OCCT BRepPrimAPI_MakePrism.
Generates exact prismatic B-Rep solids from 2D sketches.
"""
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.gp import gp_Vec

from app.schemas.feature_schema import ExtrudeFeature
from app.geometry.primitives.base import (
    make_wire_from_points,
    make_face_from_wire,
    to_gp_vec,
    validate_shape,
)


class ExtrudeBuilder:
    """
    Builds exact B-Rep solids via linear extrusion.
    Primary feature for prismatic parts (blocks, plates, brackets).
    """

    @staticmethod
    def build(feature: ExtrudeFeature) -> TopoDS_Shape:
        """
        Create extruded solid from 2D sketch.

        Args:
            feature: ExtrudeFeature schema with sketch and depth

        Returns:
            TopoDS_Shape (exact B-Rep solid)

        Raises:
            ValueError: If sketch is invalid or extrusion fails
        """
        if feature.suppressed:
            raise ValueError("Cannot build suppressed feature")

        # Validate depth
        if feature.depth <= 0:
            raise ValueError("Extrusion depth must be positive")

        sketch_points = feature.sketch.points
        if len(sketch_points) < 3:
            raise ValueError("Extrude sketch requires at least 3 points")

        # Create wire from sketch points
        try:
            wire = make_wire_from_points(sketch_points, closed=True)
        except Exception as e:
            raise ValueError(f"Failed to create sketch wire: {str(e)}")

        # Create face from wire
        try:
            face = make_face_from_wire(wire)
        except Exception as e:
            raise ValueError(f"Failed to create face from sketch: {str(e)}")

        # Create extrusion vector
        direction_vec = to_gp_vec(feature.direction)
        extrusion_vec = gp_Vec(
            direction_vec.X() * feature.depth,
            direction_vec.Y() * feature.depth,
            direction_vec.Z() * feature.depth
        )

        # Perform extrusion
        try:
            prism_builder = BRepPrimAPI_MakePrism(face, extrusion_vec)
            prism_builder.Build()  # Required in pythonocc-core 7.9.0
            if not prism_builder.IsDone():
                raise ValueError("Extrusion operation failed")

            shape = prism_builder.Shape()

        except Exception as e:
            raise ValueError(f"Extrusion failed: {str(e)}")

        # Validate resulting shape
        is_valid, errors = validate_shape(shape)
        if not is_valid:
            raise ValueError(f"Invalid shape after extrusion: {', '.join(errors)}")

        return shape


def build_extrude(feature: ExtrudeFeature) -> TopoDS_Shape:
    """
    Convenience function for building extrude features.

    Args:
        feature: ExtrudeFeature schema

    Returns:
        TopoDS_Shape (exact B-Rep solid)
    """
    return ExtrudeBuilder.build(feature)
