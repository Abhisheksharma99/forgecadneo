"""
Base geometry primitives using pythonOCC.
All geometry MUST be exact B-Rep, never approximated.
"""
from typing import List, Tuple
from OCC.Core.gp import gp_Pnt, gp_Vec, gp_Ax1, gp_Ax2, gp_Dir, gp_Trsf
from OCC.Core.BRepBuilderAPI import (
    BRepBuilderAPI_MakeEdge,
    BRepBuilderAPI_MakeWire,
    BRepBuilderAPI_MakeFace,
)
from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakePrism
from OCC.Core.TopoDS import TopoDS_Shape, TopoDS_Wire, TopoDS_Face, TopoDS_Edge
from OCC.Core.BRep import BRep_Tool
from OCC.Core.GeomAPI import GeomAPI_PointsToBSpline
from OCC.Core.TColgp import TColgp_Array1OfPnt
from OCC.Core.TopTools import TopTools_ListOfShape

from app.schemas.feature_schema import Point3D, Vector3D, Axis


def to_gp_pnt(point: Point3D) -> gp_Pnt:
    """Convert schema Point3D to OCCT gp_Pnt"""
    return gp_Pnt(point.x, point.y, point.z)


def to_gp_vec(vector: Vector3D) -> gp_Vec:
    """Convert schema Vector3D to OCCT gp_Vec"""
    return gp_Vec(vector.x, vector.y, vector.z)


def to_gp_dir(vector: Vector3D) -> gp_Dir:
    """Convert schema Vector3D to OCCT gp_Dir (automatically normalized)"""
    return gp_Dir(vector.x, vector.y, vector.z)


def to_gp_ax1(axis: Axis) -> gp_Ax1:
    """Convert schema Axis to OCCT gp_Ax1"""
    origin = to_gp_pnt(axis.origin)
    direction = to_gp_dir(axis.direction)
    return gp_Ax1(origin, direction)


def to_gp_ax2(origin: Point3D, normal: Vector3D) -> gp_Ax2:
    """Create OCCT gp_Ax2 coordinate system"""
    return gp_Ax2(to_gp_pnt(origin), to_gp_dir(normal))


def make_wire_from_points(points: List[Point3D], closed: bool = True) -> TopoDS_Wire:
    """
    Create OCCT wire from ordered points using linear segments.
    For complex profiles, use BSpline interpolation.

    Args:
        points: Ordered list of 3D points
        closed: Whether to close the wire

    Returns:
        TopoDS_Wire

    Raises:
        ValueError: If wire construction fails
    """
    if len(points) < 2:
        raise ValueError("Wire requires at least 2 points")

    wire_builder = BRepBuilderAPI_MakeWire()

    # Create edges between consecutive points
    for i in range(len(points) - 1):
        p1 = to_gp_pnt(points[i])
        p2 = to_gp_pnt(points[i + 1])

        edge_builder = BRepBuilderAPI_MakeEdge(p1, p2)
        if not edge_builder.IsDone():
            raise ValueError(f"Failed to create edge between points {i} and {i+1}")

        wire_builder.Add(edge_builder.Edge())

    # Close wire if requested
    if closed and len(points) > 2:
        p_last = to_gp_pnt(points[-1])
        p_first = to_gp_pnt(points[0])

        # Only add closing edge if points are not coincident
        if p_last.Distance(p_first) > 1e-6:
            edge_builder = BRepBuilderAPI_MakeEdge(p_last, p_first)
            if not edge_builder.IsDone():
                raise ValueError("Failed to create closing edge")
            wire_builder.Add(edge_builder.Edge())

    if not wire_builder.IsDone():
        raise ValueError("Wire construction failed")

    return wire_builder.Wire()


def make_spline_wire(points: List[Point3D], closed: bool = False) -> TopoDS_Wire:
    """
    Create smooth BSpline wire through points (for complex profiles).

    Args:
        points: Control points
        closed: Whether spline is periodic

    Returns:
        TopoDS_Wire with single BSpline edge
    """
    if len(points) < 2:
        raise ValueError("Spline requires at least 2 points")

    # Convert to OCCT point array
    pnt_array = TColgp_Array1OfPnt(1, len(points))
    for i, pt in enumerate(points):
        pnt_array.SetValue(i + 1, to_gp_pnt(pt))

    # Create BSpline curve
    spline_builder = GeomAPI_PointsToBSpline(pnt_array)
    if not spline_builder.IsDone():
        raise ValueError("BSpline curve construction failed")

    curve = spline_builder.Curve()

    # Create edge from curve
    edge_builder = BRepBuilderAPI_MakeEdge(curve)
    if not edge_builder.IsDone():
        raise ValueError("Failed to create edge from BSpline")

    # Create wire from edge
    wire_builder = BRepBuilderAPI_MakeWire(edge_builder.Edge())
    if not wire_builder.IsDone():
        raise ValueError("Failed to create wire from BSpline edge")

    return wire_builder.Wire()


def make_cylinder(
    radius: float,
    height: float,
    origin: Point3D = Point3D(x=0, y=0, z=0),
    direction: Vector3D = Vector3D(x=0, y=0, z=1)
) -> TopoDS_Shape:
    """
    Create exact cylindrical solid.

    Args:
        radius: Cylinder radius (mm)
        height: Cylinder height (mm)
        origin: Base center point
        direction: Cylinder axis direction

    Returns:
        TopoDS_Shape (solid cylinder)
    """
    if radius <= 0:
        raise ValueError("Cylinder radius must be positive")
    if height <= 0:
        raise ValueError("Cylinder height must be positive")

    ax2 = to_gp_ax2(origin, direction)
    cylinder = BRepPrimAPI_MakeCylinder(ax2, radius, height)
    cylinder.Build()  # Required in pythonocc-core 7.9.0

    if not cylinder.IsDone():
        raise ValueError("Cylinder construction failed")

    return cylinder.Shape()


def make_face_from_wire(wire: TopoDS_Wire) -> TopoDS_Face:
    """
    Create planar face from closed wire.

    Args:
        wire: Closed TopoDS_Wire

    Returns:
        TopoDS_Face
    """
    face_builder = BRepBuilderAPI_MakeFace(wire)
    if not face_builder.IsDone():
        raise ValueError("Failed to create face from wire - ensure wire is closed and planar")

    return face_builder.Face()


def validate_shape(shape: TopoDS_Shape) -> Tuple[bool, List[str]]:
    """
    Validate OCCT shape for manufacturing readiness.

    Args:
        shape: TopoDS_Shape to validate

    Returns:
        (is_valid, error_messages)
    """
    from OCC.Core.BRepCheck import BRepCheck_Analyzer

    errors = []

    if shape.IsNull():
        errors.append("Shape is null")
        return False, errors

    analyzer = BRepCheck_Analyzer(shape)
    is_valid = analyzer.IsValid()

    if not is_valid:
        errors.append("Shape contains topology errors (gaps, intersections, or invalid geometry)")

    return is_valid, errors
