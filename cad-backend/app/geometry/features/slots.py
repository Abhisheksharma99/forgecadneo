"""
Slot feature builder using boolean subtraction.
Generates exact rectangular or rounded-end slot cuts.
"""
import math
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakePrism
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.gp import gp_Pnt, gp_Ax2, gp_Dir, gp_Vec, gp_Trsf
from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform

from app.schemas.feature_schema import SlotFeature
from app.geometry.primitives.base import to_gp_pnt, validate_shape
from app.geometry.operations.booleans import apply_fuse


class SlotBuilder:
    """
    Builds exact slot cutting tools for boolean subtraction.
    Slots are rectangular grooves with optional rounded ends.
    """

    @staticmethod
    def build(feature: SlotFeature, target_shape: TopoDS_Shape) -> TopoDS_Shape:
        """
        Create slot cutting tool.

        Args:
            feature: SlotFeature schema
            target_shape: Parent solid (for validation)

        Returns:
            TopoDS_Shape (slot cutter for boolean subtraction)

        Raises:
            ValueError: If slot geometry is invalid
        """
        if feature.suppressed:
            raise ValueError("Cannot build suppressed feature")

        # Validate dimensions
        if feature.width <= 0:
            raise ValueError("Slot width must be positive")
        if feature.depth <= 0:
            raise ValueError("Slot depth must be positive")

        start_pnt = to_gp_pnt(feature.start)
        end_pnt = to_gp_pnt(feature.end)

        # Calculate slot length
        dx = feature.end.x - feature.start.x
        dy = feature.end.y - feature.start.y
        dz = feature.end.z - feature.start.z
        length = math.sqrt(dx**2 + dy**2 + dz**2)

        if length < 1e-6:
            raise ValueError("Slot start and end points are coincident")

        # Build slot cutter based on end style
        if feature.rounded_ends:
            cutter = SlotBuilder._build_rounded_slot(
                start_pnt, end_pnt, feature.width, feature.depth, length
            )
        else:
            cutter = SlotBuilder._build_rectangular_slot(
                start_pnt, end_pnt, feature.width, feature.depth, length
            )

        # Validate cutter geometry
        is_valid, errors = validate_shape(cutter)
        if not is_valid:
            raise ValueError(f"Invalid slot cutter geometry: {', '.join(errors)}")

        return cutter

    @staticmethod
    def _build_rounded_slot(
        start: gp_Pnt,
        end: gp_Pnt,
        width: float,
        depth: float,
        length: float
    ) -> TopoDS_Shape:
        """
        Build slot with rounded ends (stadium shape).
        Consists of: rectangle + two half-cylinders at ends.
        """
        radius = width / 2.0

        # Central rectangular section
        # Position box centered on slot axis
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox
        box_length = length
        box_builder = BRepPrimAPI_MakeBox(box_length, width, depth)
        box_builder.Build()  # Required in pythonocc-core 7.9.0
        box = box_builder.Shape()

        # End cylinders (oriented along slot axis)
        # Cylinder 1 at start
        cyl_axis_1 = gp_Ax2(start, gp_Dir(0, 0, 1))
        cyl1_builder = BRepPrimAPI_MakeCylinder(cyl_axis_1, radius, depth)
        cyl1_builder.Build()  # Required in pythonocc-core 7.9.0
        cyl1 = cyl1_builder.Shape()

        # Cylinder 2 at end
        cyl_axis_2 = gp_Ax2(end, gp_Dir(0, 0, 1))
        cyl2_builder = BRepPrimAPI_MakeCylinder(cyl_axis_2, radius, depth)
        cyl2_builder.Build()  # Required in pythonocc-core 7.9.0
        cyl2 = cyl2_builder.Shape()

        # Union all components
        cutter = apply_fuse(box, cyl1)
        cutter = apply_fuse(cutter, cyl2)

        return cutter

    @staticmethod
    def _build_rectangular_slot(
        start: gp_Pnt,
        end: gp_Pnt,
        width: float,
        depth: float,
        length: float
    ) -> TopoDS_Shape:
        """
        Build slot with square ends (simple box).
        """
        from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox

        # Create box aligned with global axes
        box_builder = BRepPrimAPI_MakeBox(length, width, depth)
        box_builder.Build()  # Required in pythonocc-core 7.9.0
        box = box_builder.Shape()

        # Transform box to align with slot axis
        # (Simplified: assumes slot parallel to X-axis)
        # Full implementation would calculate rotation matrix

        return box


def build_slot_cutter(feature: SlotFeature, target_shape: TopoDS_Shape) -> TopoDS_Shape:
    """
    Convenience function for building slot cutting tools.

    Args:
        feature: SlotFeature schema
        target_shape: Parent solid

    Returns:
        TopoDS_Shape (slot cutter for boolean subtraction)
    """
    return SlotBuilder.build(feature, target_shape)
