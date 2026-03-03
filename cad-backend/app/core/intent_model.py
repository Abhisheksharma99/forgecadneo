"""
Intent Model - The Core Data Structure for AI-Assisted CAD

This is the KEY CHANGE from the Fix_agents_and_3d_models.txt plan.

OLD APPROACH (BROKEN):
    AI → raw dimensions → geometry engine → garbage

NEW APPROACH (NeoCad-STYLE):
    AI → structured INTENT → OpenSCAD code → geometry

Intent JSON is designed to be:
1. AI-friendly (easy for LLMs to generate)
2. Deterministic (same intent always produces same geometry)
3. CAD-agnostic (can target OpenSCAD, CadQuery, pythonOCC)

Example Intent:
{
    "base_sketch": {
        "type": "rectangle",
        "width": 290,
        "height": 250,
        "plane": "XY"
    },
    "operations": [
        {"op": "extrude", "depth": 240},
        {"op": "cut_hole", "diameter": 140, "position": {"x": 145, "y": 125}, "through": True}
    ]
}
"""

from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any, Union, Literal
from enum import Enum


class SketchPlane(str, Enum):
    """Valid planes for 2D sketches"""
    XY = "XY"
    XZ = "XZ"
    YZ = "YZ"


class SketchType(str, Enum):
    """Valid base sketch types"""
    RECTANGLE = "rectangle"
    CIRCLE = "circle"
    POLYGON = "polygon"
    CUSTOM = "custom"  # For complex profiles defined by points


class OperationType(str, Enum):
    """Valid CAD operations"""
    EXTRUDE = "extrude"
    CUT_EXTRUDE = "cut_extrude"
    REVOLVE = "revolve"
    CUT_HOLE = "cut_hole"
    THROUGH_HOLE = "through_hole"
    FILLET = "fillet"
    CHAMFER = "chamfer"
    MIRROR = "mirror"
    PATTERN_LINEAR = "pattern_linear"
    PATTERN_CIRCULAR = "pattern_circular"


class Point2D(BaseModel):
    """2D point for sketch geometry"""
    x: float
    y: float


class Point3D(BaseModel):
    """3D point for positioning"""
    x: float
    y: float
    z: float = 0.0


# =============================================================================
# SKETCH DEFINITIONS
# =============================================================================

class RectangleSketch(BaseModel):
    """Rectangle sketch definition"""
    type: Literal["rectangle"] = "rectangle"
    width: float = Field(..., gt=0, description="Width in mm")
    height: float = Field(..., gt=0, description="Height in mm")
    plane: SketchPlane = SketchPlane.XY
    center: bool = False  # If True, center at origin


class CircleSketch(BaseModel):
    """Circle sketch definition"""
    type: Literal["circle"] = "circle"
    diameter: float = Field(..., gt=0, description="Diameter in mm")
    plane: SketchPlane = SketchPlane.XY
    center: Point2D = Point2D(x=0, y=0)


class PolygonSketch(BaseModel):
    """Polygon sketch from vertices"""
    type: Literal["polygon"] = "polygon"
    points: List[Point2D] = Field(..., min_items=3)
    plane: SketchPlane = SketchPlane.XY
    closed: bool = True


class CustomSketch(BaseModel):
    """Custom sketch from lines, arcs, circles"""
    type: Literal["custom"] = "custom"
    entities: List[Dict[str, Any]]  # Lines, arcs, circles
    plane: SketchPlane = SketchPlane.XY


# Union of all sketch types
BaseSketch = Union[RectangleSketch, CircleSketch, PolygonSketch, CustomSketch]


# =============================================================================
# OPERATION DEFINITIONS
# =============================================================================

class ExtrudeOperation(BaseModel):
    """Extrude operation - add material"""
    op: Literal["extrude"] = "extrude"
    depth: float = Field(..., gt=0, description="Extrusion depth in mm")
    direction: Literal["positive", "negative", "symmetric"] = "positive"
    draft_angle: Optional[float] = None  # Degrees, for tapered extrusion


class CutExtrudeOperation(BaseModel):
    """Cut extrude operation - remove material"""
    op: Literal["cut_extrude"] = "cut_extrude"
    sketch: BaseSketch
    position: Point3D = Point3D(x=0, y=0, z=0)
    depth: float = Field(..., gt=0, description="Cut depth in mm")
    through: bool = False  # If True, cut through entire part


class CutHoleOperation(BaseModel):
    """Simple hole operation"""
    op: Literal["cut_hole"] = "cut_hole"
    diameter: float = Field(..., gt=0)
    position: Point2D = Point2D(x=0, y=0)
    depth: Optional[float] = None  # If None, through-all
    through: bool = True


class ThroughHoleOperation(BaseModel):
    """Through hole with optional countersink/counterbore"""
    op: Literal["through_hole"] = "through_hole"
    diameter: float = Field(..., gt=0)
    position: Point2D
    counterbore_diameter: Optional[float] = None
    counterbore_depth: Optional[float] = None
    countersink_angle: Optional[float] = None


class RevolveOperation(BaseModel):
    """Revolve operation for axisymmetric parts"""
    op: Literal["revolve"] = "revolve"
    angle: float = 360.0  # Degrees
    axis: Literal["X", "Y", "Z"] = "Y"


class FilletOperation(BaseModel):
    """Fillet (round) edges"""
    op: Literal["fillet"] = "fillet"
    radius: float = Field(..., gt=0)
    edges: Literal["all", "top", "bottom", "outer", "inner"] = "all"
    edge_indices: Optional[List[int]] = None  # Specific edge indices


class ChamferOperation(BaseModel):
    """Chamfer edges"""
    op: Literal["chamfer"] = "chamfer"
    distance: float = Field(..., gt=0)
    angle: float = 45.0  # Degrees
    edges: Literal["all", "top", "bottom", "outer", "inner"] = "all"
    edge_indices: Optional[List[int]] = None


class MirrorOperation(BaseModel):
    """Mirror about a plane"""
    op: Literal["mirror"] = "mirror"
    plane: SketchPlane


class LinearPatternOperation(BaseModel):
    """Linear pattern of features"""
    op: Literal["pattern_linear"] = "pattern_linear"
    direction: Literal["X", "Y", "Z"]
    count: int = Field(..., ge=2)
    spacing: float = Field(..., gt=0)
    feature_indices: List[int] = []  # Which features to pattern


class CircularPatternOperation(BaseModel):
    """Circular pattern of features"""
    op: Literal["pattern_circular"] = "pattern_circular"
    axis: Literal["X", "Y", "Z"] = "Z"
    count: int = Field(..., ge=2)
    angle: float = 360.0  # Total angle to cover
    feature_indices: List[int] = []


# Union of all operations
Operation = Union[
    ExtrudeOperation,
    CutExtrudeOperation,
    CutHoleOperation,
    ThroughHoleOperation,
    RevolveOperation,
    FilletOperation,
    ChamferOperation,
    MirrorOperation,
    LinearPatternOperation,
    CircularPatternOperation,
]


# =============================================================================
# MAIN INTENT MODEL
# =============================================================================

class CADIntent(BaseModel):
    """
    The complete CAD intent model.

    This is the ONLY thing AI needs to produce.
    Everything downstream is deterministic.
    """

    # Metadata
    name: str = "part"
    description: Optional[str] = None
    units: Literal["mm", "inch"] = "mm"

    # Base sketch - the starting geometry
    base_sketch: BaseSketch

    # Ordered list of operations
    operations: List[Operation] = []

    # Optional: material for export metadata
    material: Optional[str] = None

    # Version for future compatibility
    version: str = "1.0"

    class Config:
        json_schema_extra = {
            "example": {
                "name": "bracket",
                "base_sketch": {
                    "type": "rectangle",
                    "width": 100,
                    "height": 50
                },
                "operations": [
                    {"op": "extrude", "depth": 20},
                    {"op": "cut_hole", "diameter": 10, "position": {"x": 25, "y": 25}, "through": True},
                    {"op": "cut_hole", "diameter": 10, "position": {"x": 75, "y": 25}, "through": True},
                    {"op": "fillet", "radius": 5, "edges": "outer"}
                ]
            }
        }


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def create_simple_block_intent(
    width: float, height: float, depth: float,
    holes: List[Dict] = None
) -> CADIntent:
    """
    Helper to create a simple extruded block intent.

    Args:
        width: Block width (X)
        height: Block height (Y)
        depth: Block depth (Z)
        holes: List of hole dicts {"diameter": d, "x": x, "y": y}
    """
    operations = [ExtrudeOperation(op="extrude", depth=depth)]

    if holes:
        for hole in holes:
            operations.append(CutHoleOperation(
                op="cut_hole",
                diameter=hole["diameter"],
                position=Point2D(x=hole["x"], y=hole["y"]),
                through=True
            ))

    return CADIntent(
        base_sketch=RectangleSketch(
            type="rectangle",
            width=width,
            height=height
        ),
        operations=operations
    )


def create_revolved_part_intent(
    profile_points: List[Dict],
    axis: str = "Y",
    holes: List[Dict] = None
) -> CADIntent:
    """
    Helper to create a revolved part intent.

    Args:
        profile_points: List of {"x": x, "y": y} defining the profile
        axis: Revolution axis
        holes: List of radial holes
    """
    operations = [RevolveOperation(op="revolve", angle=360, axis=axis)]

    if holes:
        for hole in holes:
            operations.append(CutHoleOperation(
                op="cut_hole",
                diameter=hole["diameter"],
                position=Point2D(x=hole.get("x", 0), y=hole.get("y", 0)),
                through=hole.get("through", False)
            ))

    return CADIntent(
        base_sketch=PolygonSketch(
            type="polygon",
            points=[Point2D(**p) for p in profile_points]
        ),
        operations=operations
    )


def intent_from_dict(data: Dict[str, Any]) -> CADIntent:
    """
    Parse a CADIntent from a dictionary (e.g., from JSON).

    This handles the polymorphic sketch and operation types.
    """
    return CADIntent(**data)


def intent_to_dict(intent: CADIntent) -> Dict[str, Any]:
    """
    Convert CADIntent to a JSON-serializable dictionary.
    """
    return intent.model_dump(exclude_none=True)
