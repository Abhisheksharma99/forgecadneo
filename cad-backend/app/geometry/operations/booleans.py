"""
Boolean operations using OCCT BRepAlgoAPI.
All operations preserve exact B-Rep topology (no meshing).
"""
from typing import List
from OCC.Core.BRepAlgoAPI import (
    BRepAlgoAPI_Cut,
    BRepAlgoAPI_Fuse,
    BRepAlgoAPI_Common,
)
from OCC.Core.TopoDS import TopoDS_Shape

from app.geometry.primitives.base import validate_shape


class BooleanOperations:
    """
    Exact B-Rep boolean operations.
    All operations maintain manufacturing-grade topology.
    """

    @staticmethod
    def cut(base_shape: TopoDS_Shape, cutting_tool: TopoDS_Shape) -> TopoDS_Shape:
        """
        Boolean subtraction (base - tool).
        Used for holes, pockets, slots, keyways.

        Args:
            base_shape: Solid to cut from
            cutting_tool: Tool shape to subtract

        Returns:
            TopoDS_Shape (base with material removed)

        Raises:
            ValueError: If operation fails or produces invalid geometry
        """
        if base_shape.IsNull():
            raise ValueError("Base shape is null")
        if cutting_tool.IsNull():
            raise ValueError("Cutting tool is null")

        try:
            cut_op = BRepAlgoAPI_Cut(base_shape, cutting_tool)
            cut_op.Build()

            if not cut_op.IsDone():
                raise ValueError("Boolean cut operation failed")

            result = cut_op.Shape()

            if result.IsNull():
                raise ValueError("Cut operation produced null shape")

            # Validate result
            is_valid, errors = validate_shape(result)
            if not is_valid:
                raise ValueError(f"Invalid shape after cut: {', '.join(errors)}")

            return result

        except Exception as e:
            raise ValueError(f"Boolean cut failed: {str(e)}")

    @staticmethod
    def fuse(shape1: TopoDS_Shape, shape2: TopoDS_Shape) -> TopoDS_Shape:
        """
        Boolean union (shape1 + shape2).
        Combines multiple solids into single body.

        Args:
            shape1: First solid
            shape2: Second solid

        Returns:
            TopoDS_Shape (unified solid)

        Raises:
            ValueError: If operation fails
        """
        if shape1.IsNull() or shape2.IsNull():
            raise ValueError("Cannot fuse null shapes")

        try:
            fuse_op = BRepAlgoAPI_Fuse(shape1, shape2)
            fuse_op.Build()

            if not fuse_op.IsDone():
                raise ValueError("Boolean fuse operation failed")

            result = fuse_op.Shape()

            # Validate result
            is_valid, errors = validate_shape(result)
            if not is_valid:
                raise ValueError(f"Invalid shape after fuse: {', '.join(errors)}")

            return result

        except Exception as e:
            raise ValueError(f"Boolean fuse failed: {str(e)}")

    @staticmethod
    def intersect(shape1: TopoDS_Shape, shape2: TopoDS_Shape) -> TopoDS_Shape:
        """
        Boolean intersection (shape1 ∩ shape2).
        Returns common volume.

        Args:
            shape1: First solid
            shape2: Second solid

        Returns:
            TopoDS_Shape (intersection volume)

        Raises:
            ValueError: If operation fails
        """
        if shape1.IsNull() or shape2.IsNull():
            raise ValueError("Cannot intersect null shapes")

        try:
            common_op = BRepAlgoAPI_Common(shape1, shape2)
            common_op.Build()

            if not common_op.IsDone():
                raise ValueError("Boolean intersection operation failed")

            result = common_op.Shape()

            # Validate result
            is_valid, errors = validate_shape(result)
            if not is_valid:
                raise ValueError(f"Invalid shape after intersection: {', '.join(errors)}")

            return result

        except Exception as e:
            raise ValueError(f"Boolean intersection failed: {str(e)}")

    @staticmethod
    def multi_cut(base_shape: TopoDS_Shape, cutting_tools: List[TopoDS_Shape]) -> TopoDS_Shape:
        """
        Sequential boolean cuts (for multiple holes/features).

        Args:
            base_shape: Starting solid
            cutting_tools: List of shapes to subtract in order

        Returns:
            TopoDS_Shape (base with all cuts applied)

        Raises:
            ValueError: If any cut operation fails
        """
        result = base_shape

        for i, tool in enumerate(cutting_tools):
            try:
                result = BooleanOperations.cut(result, tool)
            except Exception as e:
                raise ValueError(f"Multi-cut failed at tool {i}: {str(e)}")

        return result

    @staticmethod
    def multi_fuse(shapes: List[TopoDS_Shape]) -> TopoDS_Shape:
        """
        Sequential boolean unions (combine multiple solids).

        Args:
            shapes: List of solids to combine

        Returns:
            TopoDS_Shape (unified solid)

        Raises:
            ValueError: If any fuse operation fails or list is empty
        """
        if not shapes:
            raise ValueError("Cannot fuse empty list of shapes")

        if len(shapes) == 1:
            return shapes[0]

        result = shapes[0]

        for i in range(1, len(shapes)):
            try:
                result = BooleanOperations.fuse(result, shapes[i])
            except Exception as e:
                raise ValueError(f"Multi-fuse failed at shape {i}: {str(e)}")

        return result


def apply_cut(base: TopoDS_Shape, tool: TopoDS_Shape) -> TopoDS_Shape:
    """Convenience function for boolean cut"""
    return BooleanOperations.cut(base, tool)


def apply_fuse(shape1: TopoDS_Shape, shape2: TopoDS_Shape) -> TopoDS_Shape:
    """Convenience function for boolean union"""
    return BooleanOperations.fuse(shape1, shape2)


def apply_intersect(shape1: TopoDS_Shape, shape2: TopoDS_Shape) -> TopoDS_Shape:
    """Convenience function for boolean intersection"""
    return BooleanOperations.intersect(shape1, shape2)
