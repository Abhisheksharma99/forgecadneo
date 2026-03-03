"""
Sketch JSON Schema - The missing layer between 2D drawings and 3D models.

This is the CRITICAL abstraction that was missing from the pipeline.
Instead of jumping from measurements → 3D, we now go:
    Measurements → 2D Sketches → Feature Intent → Feature Tree → 3D Model

This matches how professional CAD systems (SolidWorks, Fusion360, NX) actually work.
"""
from pydantic import BaseModel, Field
from typing import List, Optional, Literal, Tuple, Dict, Any, Union
from enum import Enum


class SketchEntityType(str, Enum):
    """Types of 2D sketch entities"""
    LINE = "line"
    ARC = "arc"
    CIRCLE = "circle"
    ELLIPSE = "ellipse"
    SPLINE = "spline"
    POINT = "point"


class ConstraintType(str, Enum):
    """CAD-native constraints"""
    HORIZONTAL = "horizontal"
    VERTICAL = "vertical"
    PARALLEL = "parallel"
    PERPENDICULAR = "perpendicular"
    CONCENTRIC = "concentric"
    TANGENT = "tangent"
    COINCIDENT = "coincident"
    SYMMETRIC = "symmetric"
    EQUAL = "equal"


class DimensionType(str, Enum):
    """Dimension types in sketches"""
    LENGTH = "length"
    RADIUS = "radius"
    DIAMETER = "diameter"
    ANGLE = "angle"
    DISTANCE = "distance"


class Point2D(BaseModel):
    """2D point in sketch plane"""
    x: float
    y: float


class SketchEntity(BaseModel):
    """Base 2D sketch entity"""
    id: str = Field(..., description="Unique entity ID (e.g., 'line_1', 'circle_2')")
    type: SketchEntityType
    construction: bool = Field(False, description="Is this a construction line?")


class LineEntity(SketchEntity):
    """2D line segment"""
    type: Literal[SketchEntityType.LINE] = SketchEntityType.LINE
    start: Point2D
    end: Point2D


class ArcEntity(SketchEntity):
    """2D circular arc"""
    type: Literal[SketchEntityType.ARC] = SketchEntityType.ARC
    center: Point2D
    radius: float
    start_angle: float = Field(..., description="Start angle in degrees")
    end_angle: float = Field(..., description="End angle in degrees")
    clockwise: bool = Field(True, description="Arc direction")


class CircleEntity(SketchEntity):
    """2D circle"""
    type: Literal[SketchEntityType.CIRCLE] = SketchEntityType.CIRCLE
    center: Point2D
    radius: float


class EllipseEntity(SketchEntity):
    """2D ellipse"""
    type: Literal[SketchEntityType.ELLIPSE] = SketchEntityType.ELLIPSE
    center: Point2D
    major_radius: float
    minor_radius: float
    rotation: float = Field(0.0, description="Rotation angle in degrees")


class SplineEntity(SketchEntity):
    """2D spline curve"""
    type: Literal[SketchEntityType.SPLINE] = SketchEntityType.SPLINE
    control_points: List[Point2D]
    degree: int = Field(3, description="Spline degree (usually 2 or 3)")


class SketchConstraint(BaseModel):
    """Geometric constraint between entities"""
    type: ConstraintType
    entities: List[str] = Field(..., description="Entity IDs involved in this constraint")
    value: Optional[float] = Field(None, description="Constraint value (if applicable)")


class SketchDimension(BaseModel):
    """Dimension annotation on sketch entity"""
    entity: str = Field(..., description="Entity ID this dimension applies to")
    type: DimensionType
    value: float
    unit: str = Field("mm", description="Unit of measurement")
    tolerance: Optional[str] = Field(None, description="Tolerance string (e.g., '+0.072/-0.046')")


class SketchPlane(str, Enum):
    """Standard sketch planes"""
    XY = "XY"
    XZ = "XZ"
    YZ = "YZ"
    CUSTOM = "custom"


class ViewType(str, Enum):
    """Engineering view types"""
    FRONT = "front"
    TOP = "top"
    RIGHT = "right"
    LEFT = "left"
    BOTTOM = "bottom"
    ISOMETRIC = "isometric"
    SECTION = "section"
    DETAIL = "detail"


class Sketch(BaseModel):
    """
    Complete 2D sketch definition.

    This is what AI/CV should output instead of trying to create 3D geometry directly.
    """
    sketch_id: str = Field(..., description="Unique sketch ID")
    view: ViewType = Field(..., description="Engineering view this sketch came from")
    plane: SketchPlane = Field(SketchPlane.XY, description="Sketch plane")

    # Geometry
    entities: List[Union[LineEntity, ArcEntity, CircleEntity, EllipseEntity, SplineEntity]] = Field(
        ...,
        description="List of sketch entities (lines, arcs, circles, etc.)"
    )

    # Constraints
    constraints: List[SketchConstraint] = Field(
        default_factory=list,
        description="Geometric constraints"
    )

    # Dimensions
    dimensions: List[SketchDimension] = Field(
        default_factory=list,
        description="Dimensional constraints"
    )

    # Metadata
    closed_profiles: List[List[str]] = Field(
        default_factory=list,
        description="Lists of entity IDs forming closed profiles"
    )
    symmetry_axes: List[str] = Field(
        default_factory=list,
        description="Entity IDs that are symmetry axes"
    )

    confidence: float = Field(1.0, ge=0.0, le=1.0, description="Detection confidence")
    warnings: List[str] = Field(default_factory=list, description="Extraction warnings")


class SketchExtractionResult(BaseModel):
    """Result of sketch extraction from a view"""
    view_id: str
    sketches: List[Sketch] = Field(..., description="Extracted sketches from this view")
    image_overlay_base64: Optional[str] = Field(
        None,
        description="Base64-encoded image with sketch overlay for user review"
    )
    success: bool = True
    warnings: List[str] = Field(default_factory=list)


class ProfileType(str, Enum):
    """Types of closed profiles detected"""
    RECTANGLE = "rectangle"
    CIRCLE = "circle"
    POLYGON = "polygon"
    COMPLEX = "complex"


class DetectedProfile(BaseModel):
    """A closed profile detected in a sketch"""
    profile_id: str
    type: ProfileType
    entity_ids: List[str] = Field(..., description="Sketch entities forming this profile")
    is_outer: bool = Field(True, description="Is this the outer profile or an inner hole?")
    bounding_box: Tuple[float, float, float, float] = Field(
        ...,
        description="(min_x, min_y, max_x, max_y)"
    )
    area: float = Field(..., description="Approximate area in sketch units²")

    # User will specify intent for this profile
    intent: Optional[str] = Field(
        None,
        description="User-specified intent (will be set in confirmation step)"
    )


class SketchAnalysis(BaseModel):
    """
    Analysis of sketch to help user understand what was detected.
    This is shown to user for confirmation.
    """
    sketch_id: str
    detected_profiles: List[DetectedProfile]
    potential_holes: List[str] = Field(
        default_factory=list,
        description="Profile IDs that might be holes"
    )
    potential_bosses: List[str] = Field(
        default_factory=list,
        description="Profile IDs that might be bosses/extrusions"
    )
    symmetry_detected: bool = False
    symmetry_axis: Optional[str] = Field(None, description="Entity ID of symmetry axis if detected")

    # Suggestions for user
    suggestions: List[str] = Field(
        default_factory=list,
        description="AI suggestions for feature operations"
    )
