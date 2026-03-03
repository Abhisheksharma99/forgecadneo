"""
Strict parametric feature schemas for CAD geometry generation.
All dimensions in millimeters. No approximations.
"""
from enum import Enum
from typing import List, Optional, Union, Literal
from pydantic import BaseModel, Field, field_validator, model_validator
import math


class Units(str, Enum):
    """Only metric millimeters supported for manufacturing safety"""
    MM = "mm"


class Material(BaseModel):
    """Material metadata - does not affect geometry"""
    name: str = Field(..., description="Material designation (e.g., 'AISI 304')")
    density: Optional[float] = Field(None, gt=0, description="Density in g/cm³")
    properties: Optional[dict] = Field(default_factory=dict)


class Point3D(BaseModel):
    """3D point in millimeters"""
    x: float
    y: float
    z: float


class Vector3D(BaseModel):
    """3D direction vector (normalized during validation)"""
    x: float
    y: float
    z: float

    @field_validator('x', 'y', 'z')
    @classmethod
    def check_not_all_zero(cls, v, info):
        return v

    @model_validator(mode='after')
    def normalize_vector(self):
        magnitude = math.sqrt(self.x**2 + self.y**2 + self.z**2)
        if magnitude < 1e-6:
            raise ValueError("Vector magnitude too small (near-zero vector)")
        self.x /= magnitude
        self.y /= magnitude
        self.z /= magnitude
        return self


class Axis(BaseModel):
    """Axis definition for revolve/rotation operations"""
    origin: Point3D
    direction: Vector3D


class FeatureType(str, Enum):
    """Supported OCCT-backed feature types"""
    REVOLVE = "revolve"
    EXTRUDE = "extrude"
    HOLE = "hole"
    SLOT = "slot"
    KEYWAY = "keyway"
    TAPER = "taper"
    FILLET = "fillet"
    CHAMFER = "chamfer"
    BOOLEAN_CUT = "boolean_cut"
    BOOLEAN_UNION = "boolean_union"


class RevolveProfile(BaseModel):
    """2D profile points for revolution (Z-axis assumed)"""
    points: List[Point3D] = Field(..., min_length=3, description="Ordered profile points")
    closed: bool = Field(True, description="Whether profile is closed")

    @field_validator('points')
    @classmethod
    def validate_coplanar_xy(cls, v):
        """For Z-axis revolution, all points must have X or Y constant (2D profile in XZ or YZ plane)"""
        if len(v) < 3:
            raise ValueError("Profile requires at least 3 points")
        # Check if all points lie in a plane containing the Z-axis
        # Most common: XZ plane (all Y=0) or YZ plane (all X=0)
        y_vals = [p.y for p in v]
        x_vals = [p.x for p in v]

        # Allow profiles in XZ plane (Y constant) or YZ plane (X constant)
        y_constant = max(y_vals) - min(y_vals) < 1e-3
        x_constant = max(x_vals) - min(x_vals) < 1e-3

        if not (y_constant or x_constant):
            raise ValueError("Profile must lie in XZ plane (Y=constant) or YZ plane (X=constant) for Z-axis revolution")

        return v


class RevolveFeature(BaseModel):
    """Axisymmetric revolve feature - most common for turned parts"""
    type: Literal[FeatureType.REVOLVE] = FeatureType.REVOLVE
    profile: RevolveProfile
    axis: Axis = Field(default_factory=lambda: Axis(
        origin=Point3D(x=0, y=0, z=0),
        direction=Vector3D(x=0, y=0, z=1)
    ))
    angle: float = Field(360.0, ge=0, le=360, description="Revolution angle in degrees")
    suppressed: bool = Field(False, description="If True, skip this feature")

    @field_validator('angle')
    @classmethod
    def validate_angle(cls, v):
        if v <= 0:
            raise ValueError("Revolution angle must be positive")
        return v


class ExtrudeSketch(BaseModel):
    """2D sketch for extrusion"""
    points: List[Point3D]
    plane_normal: Vector3D = Field(default_factory=lambda: Vector3D(x=0, y=0, z=1))


class ExtrudeFeature(BaseModel):
    """Linear extrusion feature"""
    type: Literal[FeatureType.EXTRUDE] = FeatureType.EXTRUDE
    sketch: ExtrudeSketch
    depth: float = Field(..., gt=0, description="Extrusion depth in mm")
    direction: Vector3D = Field(default_factory=lambda: Vector3D(x=0, y=0, z=1))
    suppressed: bool = False

    @field_validator('depth')
    @classmethod
    def validate_depth(cls, v):
        if v <= 0 or v > 10000:
            raise ValueError("Extrusion depth must be in range (0, 10000]mm")
        return v


class HoleType(str, Enum):
    """Hole geometry types"""
    THROUGH = "through"
    BLIND = "blind"
    COUNTERSINK = "countersink"
    COUNTERBORE = "counterbore"


class HoleFeature(BaseModel):
    """Cylindrical hole feature (always a boolean cut)"""
    type: Literal[FeatureType.HOLE] = FeatureType.HOLE
    center: Point3D
    diameter: float = Field(..., gt=0, description="Hole diameter in mm")
    depth: Optional[float] = Field(None, gt=0, description="Depth for blind holes")
    hole_type: HoleType = HoleType.THROUGH
    direction: Vector3D = Field(default_factory=lambda: Vector3D(x=0, y=0, z=-1))
    suppressed: bool = False

    @model_validator(mode='after')
    def validate_blind_depth(self):
        if self.hole_type == HoleType.BLIND and self.depth is None:
            raise ValueError("Blind holes require explicit depth")
        if self.hole_type == HoleType.THROUGH and self.depth is not None:
            raise ValueError("Through holes cannot have depth specified")
        return self

    @field_validator('diameter')
    @classmethod
    def validate_diameter(cls, v):
        if v <= 0 or v > 1000:
            raise ValueError("Hole diameter out of manufacturing range")
        return v


class SlotFeature(BaseModel):
    """Rectangular or rounded slot feature"""
    type: Literal[FeatureType.SLOT] = FeatureType.SLOT
    start: Point3D
    end: Point3D
    width: float = Field(..., gt=0)
    depth: float = Field(..., gt=0)
    rounded_ends: bool = Field(True, description="Circular ends vs square")
    suppressed: bool = False


class KeywayFeature(BaseModel):
    """Standard keyway cut (rectangular groove)"""
    type: Literal[FeatureType.KEYWAY] = FeatureType.KEYWAY
    position: Point3D
    width: float = Field(..., gt=0, description="Keyway width")
    depth: float = Field(..., gt=0, description="Keyway depth")
    length: float = Field(..., gt=0, description="Keyway length")
    orientation: Vector3D = Field(default_factory=lambda: Vector3D(x=1, y=0, z=0))
    suppressed: bool = False


class TaperFeature(BaseModel):
    """Conical taper on cylindrical surface"""
    type: Literal[FeatureType.TAPER] = FeatureType.TAPER
    axis: Axis
    angle: float = Field(..., gt=0, lt=45, description="Taper angle in degrees")
    length: float = Field(..., gt=0)
    suppressed: bool = False


class FilletFeature(BaseModel):
    """Edge fillet/radius"""
    type: Literal[FeatureType.FILLET] = FeatureType.FILLET
    radius: float = Field(..., gt=0, description="Fillet radius in mm")
    edge_indices: Optional[List[int]] = Field(None, description="Target edge indices (None = all edges)")
    suppressed: bool = False

    @field_validator('radius')
    @classmethod
    def validate_radius(cls, v):
        if v <= 0 or v > 500:
            raise ValueError("Fillet radius out of practical range")
        return v


class ChamferFeature(BaseModel):
    """Edge chamfer"""
    type: Literal[FeatureType.CHAMFER] = FeatureType.CHAMFER
    distance: float = Field(..., gt=0, description="Chamfer distance in mm")
    angle: float = Field(45.0, gt=0, lt=90, description="Chamfer angle in degrees")
    edge_indices: Optional[List[int]] = None
    suppressed: bool = False


# Union type for all feature variants
Feature = Union[
    RevolveFeature,
    ExtrudeFeature,
    HoleFeature,
    SlotFeature,
    KeywayFeature,
    TaperFeature,
    FilletFeature,
    ChamferFeature,
]


class PartDefinition(BaseModel):
    """
    Complete parametric part definition.
    This is the canonical contract between AI/UI and geometry engine.
    """
    name: str = Field(..., description="Part identifier")
    units: Units = Units.MM
    material: Optional[Material] = None
    features: List[Feature] = Field(..., min_length=1, description="Ordered feature tree")

    # Metadata
    version: str = Field("1.0.0", description="Schema version")
    author: Optional[str] = None
    timestamp: Optional[str] = None

    @field_validator('features')
    @classmethod
    def validate_feature_order(cls, v):
        """Ensure at least one base feature (revolve/extrude)"""
        if not v:
            raise ValueError("Part must have at least one feature")

        base_features = [f for f in v if f.type in [FeatureType.REVOLVE, FeatureType.EXTRUDE]]
        if not base_features:
            raise ValueError("Part must start with a base feature (revolve or extrude)")

        return v

    class Config:
        json_schema_extra = {
            "example": {
                "name": "shaft_001",
                "units": "mm",
                "material": {"name": "AISI 1045", "density": 7.85},
                "features": [
                    {
                        "type": "revolve",
                        "profile": {
                            "points": [
                                {"x": 0, "y": 0, "z": 0},
                                {"x": 25, "y": 0, "z": 0},
                                {"x": 25, "y": 0, "z": 100},
                                {"x": 0, "y": 0, "z": 100}
                            ],
                            "closed": True
                        },
                        "angle": 360
                    },
                    {
                        "type": "hole",
                        "center": {"x": 0, "y": 0, "z": 50},
                        "diameter": 10,
                        "hole_type": "through"
                    }
                ]
            }
        }


class ValidationResult(BaseModel):
    """Validation output before geometry generation"""
    valid: bool
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    part_definition: Optional[PartDefinition] = None


class GeometryGenerationRequest(BaseModel):
    """API request for geometry generation"""
    part_definition: PartDefinition
    export_formats: List[Literal["step", "iges", "stl"]] = Field(default=["step"])
    tessellation_quality: float = Field(0.1, ge=0.001, le=1.0, description="For STL preview only")


class GeometryGenerationResponse(BaseModel):
    """API response with file paths/data"""
    success: bool
    part_name: str
    files: dict[str, str] = Field(description="Format -> file path mapping")
    validation: ValidationResult
    metadata: dict = Field(default_factory=dict)
    errors: Optional[List[str]] = None
