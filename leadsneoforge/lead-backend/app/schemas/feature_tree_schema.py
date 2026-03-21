"""
Feature Tree JSON Schema - CAD-native feature definition.

This is the deterministic layer between user-confirmed sketches and 3D geometry.
Replaces the ambiguous "AI guessing" with explicit feature definitions.

This matches exactly how SolidWorks, Fusion360, NX, and Creo work internally.
"""
from pydantic import BaseModel, Field
from typing import List, Optional, Literal, Dict, Any, Union
from enum import Enum


class FeatureOperation(str, Enum):
    """Feature operations (CAD-native)"""
    EXTRUDE = "extrude"
    CUT = "cut"  # Extrude cut
    REVOLVE = "revolve"
    REVOLVE_CUT = "revolve_cut"
    SWEEP = "sweep"
    LOFT = "loft"
    FILLET = "fillet"
    CHAMFER = "chamfer"
    HOLE = "hole"  # Wizard hole (counterbore, countersink, etc.)
    SHELL = "shell"
    DRAFT = "draft"
    MIRROR = "mirror"
    PATTERN_LINEAR = "pattern_linear"
    PATTERN_CIRCULAR = "pattern_circular"


class ExtrudeEndType(str, Enum):
    """Extrude termination types"""
    BLIND = "blind"  # Specific depth
    THROUGH_ALL = "through_all"  # Through entire part
    UP_TO_SURFACE = "up_to_surface"  # Up to a face
    UP_TO_NEXT = "up_to_next"  # Up to next face


class Direction3D(BaseModel):
    """3D direction vector"""
    x: float
    y: float
    z: float


class Point3D(BaseModel):
    """3D point"""
    x: float
    y: float
    z: float


class BaseFeature(BaseModel):
    """Base class for all features"""
    id: str = Field(..., description="Unique feature ID")
    type: FeatureOperation
    name: Optional[str] = Field(None, description="User-friendly feature name")
    suppressed: bool = Field(False, description="Is this feature suppressed?")


class ExtrudeFeatureTree(BaseFeature):
    """
    Extrude feature - adds or removes material.

    This is the most common CAD operation.
    """
    type: Literal[FeatureOperation.EXTRUDE, FeatureOperation.CUT]
    sketch_id: str = Field(..., description="ID of sketch to extrude")
    profile_id: Optional[str] = Field(
        None,
        description="Specific profile within sketch (if sketch has multiple closed profiles)"
    )

    # Extrusion parameters
    direction: Direction3D = Field(
        Direction3D(x=0, y=0, z=1),
        description="Extrusion direction (default: +Z)"
    )
    depth: Optional[float] = Field(None, description="Extrusion depth (for BLIND)")
    end_type: ExtrudeEndType = Field(ExtrudeEndType.BLIND, description="How extrusion terminates")

    # Boolean operation
    operation: Literal["add", "cut"] = Field(
        "add",
        description="add=adds material (boss), cut=removes material (pocket)"
    )

    # Advanced options
    draft_angle: float = Field(0.0, description="Draft angle in degrees")
    symmetric: bool = Field(False, description="Extrude symmetrically in both directions")


class RevolveFeatureTree(BaseFeature):
    """
    Revolve feature - rotates a profile around an axis.

    Common for shafts, bowls, vases, etc.
    """
    type: Literal[FeatureOperation.REVOLVE, FeatureOperation.REVOLVE_CUT]
    sketch_id: str = Field(..., description="ID of sketch to revolve")
    profile_id: Optional[str] = Field(None, description="Specific profile within sketch")

    # Revolve axis
    axis_start: Point3D = Field(..., description="Axis start point")
    axis_end: Point3D = Field(..., description="Axis end point")

    # Revolve angle
    angle: float = Field(360.0, description="Rotation angle in degrees")

    # Boolean operation
    operation: Literal["add", "cut"] = Field("add", description="add or cut material")


class FilletFeatureTree(BaseFeature):
    """Fillet feature - rounds edges"""
    type: Literal[FeatureOperation.FILLET] = FeatureOperation.FILLET
    edge_ids: List[str] = Field(..., description="Edge IDs to fillet")
    radius: float = Field(..., description="Fillet radius")

    # Advanced options
    variable_radius: Optional[Dict[str, float]] = Field(
        None,
        description="Variable radius along edge {position: radius}"
    )


class ChamferFeatureTree(BaseFeature):
    """Chamfer feature - bevels edges"""
    type: Literal[FeatureOperation.CHAMFER] = FeatureOperation.CHAMFER
    edge_ids: List[str] = Field(..., description="Edge IDs to chamfer")
    distance: float = Field(..., description="Chamfer distance")
    angle: float = Field(45.0, description="Chamfer angle in degrees")


class HoleType(str, Enum):
    """Standard hole types"""
    SIMPLE = "simple"  # Straight hole
    COUNTERBORE = "counterbore"  # Flat-bottomed larger hole at top
    COUNTERSINK = "countersink"  # Conical hole at top
    TAPPED = "tapped"  # Threaded hole


class HoleFeatureTree(BaseFeature):
    """
    Wizard hole feature - standardized holes.

    This is cleaner than modeling holes as extrude-cuts.
    """
    type: Literal[FeatureOperation.HOLE] = FeatureOperation.HOLE
    hole_type: HoleType
    position: Point3D = Field(..., description="Hole center position")
    direction: Direction3D = Field(
        Direction3D(x=0, y=0, z=-1),
        description="Hole direction (usually -Z)"
    )

    # Hole dimensions
    diameter: float = Field(..., description="Main hole diameter")
    depth: float = Field(..., description="Hole depth")
    through_all: bool = Field(False, description="Goes through entire part?")

    # Counterbore/Countersink
    cb_diameter: Optional[float] = Field(None, description="Counterbore/sink diameter")
    cb_depth: Optional[float] = Field(None, description="Counterbore depth")
    cb_angle: Optional[float] = Field(None, description="Countersink angle")

    # Threading
    thread_diameter: Optional[float] = Field(None, description="Thread diameter (for tapped holes)")
    thread_pitch: Optional[float] = Field(None, description="Thread pitch")


class MirrorFeatureTree(BaseFeature):
    """Mirror feature - mirrors features across a plane"""
    type: Literal[FeatureOperation.MIRROR] = FeatureOperation.MIRROR
    feature_ids: List[str] = Field(..., description="Feature IDs to mirror")
    plane_origin: Point3D = Field(..., description="Mirror plane origin")
    plane_normal: Direction3D = Field(..., description="Mirror plane normal")


class PatternLinearFeatureTree(BaseFeature):
    """Linear pattern - repeats features in a line"""
    type: Literal[FeatureOperation.PATTERN_LINEAR] = FeatureOperation.PATTERN_LINEAR
    feature_ids: List[str] = Field(..., description="Feature IDs to pattern")
    direction: Direction3D = Field(..., description="Pattern direction")
    count: int = Field(..., ge=2, description="Number of instances")
    spacing: float = Field(..., description="Distance between instances")


class PatternCircularFeatureTree(BaseFeature):
    """Circular pattern - repeats features around an axis"""
    type: Literal[FeatureOperation.PATTERN_CIRCULAR] = FeatureOperation.PATTERN_CIRCULAR
    feature_ids: List[str] = Field(..., description="Feature IDs to pattern")
    axis_start: Point3D = Field(..., description="Rotation axis start")
    axis_end: Point3D = Field(..., description="Rotation axis end")
    count: int = Field(..., ge=2, description="Number of instances")
    angle: float = Field(360.0, description="Total angle to distribute instances")


# Union type for all feature types
FeatureTreeNode = Union[
    ExtrudeFeatureTree,
    RevolveFeatureTree,
    FilletFeatureTree,
    ChamferFeatureTree,
    HoleFeatureTree,
    MirrorFeatureTree,
    PatternLinearFeatureTree,
    PatternCircularFeatureTree,
]


class PartUnits(str, Enum):
    """Part units"""
    MM = "mm"
    CM = "cm"
    M = "m"
    INCH = "inch"
    FOOT = "foot"


class Material(BaseModel):
    """Material definition"""
    name: str = Field("Steel", description="Material name")
    density: Optional[float] = Field(None, description="Density (g/cm³)")
    properties: Dict[str, Any] = Field(default_factory=dict, description="Additional properties")


class FeatureTree(BaseModel):
    """
    Complete feature tree definition.

    This is the DETERMINISTIC input to the geometry engine.
    NO AI, NO guessing - just execute this tree.

    This replaces the broken "dimensions → guess geometry" approach.
    """
    part_name: str = Field("Part1", description="Part name")
    units: PartUnits = Field(PartUnits.MM, description="Part units")
    material: Material = Field(default_factory=Material, description="Part material")

    # Origin
    origin: Point3D = Field(
        Point3D(x=0, y=0, z=0),
        description="Part origin"
    )

    # Feature list (ORDER MATTERS!)
    features: List[FeatureTreeNode] = Field(
        ...,
        description="Ordered list of features to execute"
    )

    # Metadata
    metadata: Dict[str, Any] = Field(
        default_factory=dict,
        description="Additional metadata"
    )


class FeatureTreeValidationResult(BaseModel):
    """Result of feature tree validation"""
    valid: bool
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class FeatureIntentConfirmation(BaseModel):
    """
    User confirmation of feature intent for a sketch.

    This is the CRITICAL user input that AI cannot determine.
    """
    sketch_id: str
    profile_id: Optional[str] = Field(None, description="Specific profile if multiple")

    # User answers these questions:
    operation: FeatureOperation = Field(
        ...,
        description="What operation? (extrude, cut, revolve, etc.)"
    )
    is_add_material: bool = Field(
        True,
        description="Does this add material (True) or remove it (False)?"
    )
    depth: Optional[float] = Field(
        None,
        description="Extrusion/cut depth (if applicable)"
    )
    end_type: ExtrudeEndType = Field(
        ExtrudeEndType.BLIND,
        description="How does this feature terminate?"
    )
    direction: Optional[Direction3D] = Field(
        None,
        description="Feature direction (if not default)"
    )

    # For revolve
    revolve_axis_entity_id: Optional[str] = Field(
        None,
        description="Entity ID to use as revolve axis (if operation=revolve)"
    )
    revolve_angle: float = Field(
        360.0,
        description="Revolve angle in degrees"
    )

    # Additional context
    notes: Optional[str] = Field(None, description="User notes about this feature")
