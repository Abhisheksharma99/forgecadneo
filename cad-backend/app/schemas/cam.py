"""
Request/response schemas for the CAM API.

Stored values are always SI (mm, m/min, mm/tooth). A library carries a `units`
preference so an imperial shop can enter and read inches; conversion happens at
this boundary and nowhere deeper.
"""
from __future__ import annotations

from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.cam import TOOL_MATERIALS, TOOL_TYPES

MM_PER_INCH = 25.4

Units = Literal["mm", "inch"]
PostName = Literal["linuxcnc", "mach3", "haas", "fanuc", "grbl"]


# ---------------------------------------------------------------------------
# Tool libraries
# ---------------------------------------------------------------------------

class ToolLibraryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    units: Units = "mm"
    is_default: bool = False


class ToolLibraryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    units: Optional[Units] = None
    is_default: Optional[bool] = None


class ToolLibraryResponse(BaseModel):
    id: UUID
    name: str
    description: Optional[str]
    units: str
    is_default: bool
    tool_count: int = 0

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

class ToolBase(BaseModel):
    tool_number: int = Field(ge=1, le=999)
    name: str = Field(min_length=1, max_length=120)
    tool_type: str
    diameter_mm: float = Field(gt=0, le=500)
    flutes: int = Field(default=2, ge=1, le=24)
    corner_radius_mm: float = Field(default=0.0, ge=0)
    flute_length_mm: Optional[float] = Field(default=None, gt=0)
    stickout_mm: Optional[float] = Field(default=None, gt=0)
    point_angle_deg: Optional[float] = Field(default=None, gt=0, lt=180)
    thread_pitch_mm: Optional[float] = Field(default=None, gt=0)
    material: str = "carbide"
    coating: Optional[str] = Field(default=None, max_length=40)
    surface_speed_m_min: Optional[float] = Field(default=None, gt=0)
    feed_per_tooth_mm: Optional[float] = Field(default=None, gt=0)
    rated_for_material: str = "aluminium"
    max_doc_mm: Optional[float] = Field(default=None, gt=0)
    max_woc_mm: Optional[float] = Field(default=None, gt=0)
    fixed_rpm: Optional[int] = Field(default=None, gt=0, le=100000)
    fixed_feed_mm_min: Optional[float] = Field(default=None, gt=0)
    coolant: Literal["flood", "mist", "off"] = "flood"
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("tool_type")
    @classmethod
    def known_type(cls, v: str) -> str:
        v = v.lower().strip()
        if v not in TOOL_TYPES:
            raise ValueError(f"tool_type must be one of: {', '.join(TOOL_TYPES)}")
        return v

    @field_validator("material")
    @classmethod
    def known_material(cls, v: str) -> str:
        v = v.lower().strip()
        if v not in TOOL_MATERIALS:
            raise ValueError(f"material must be one of: {', '.join(TOOL_MATERIALS)}")
        return v

    @field_validator("thread_pitch_mm")
    @classmethod
    def pitch_is_sane(cls, v: Optional[float]) -> Optional[float]:
        # A thread finer than 0.1mm or coarser than 10mm is a data-entry slip,
        # and tapping feed is derived directly from this number.
        if v is not None and not (0.1 <= v <= 10.0):
            raise ValueError("thread_pitch_mm should be between 0.1 and 10 mm")
        return v


class ToolCreate(ToolBase):
    pass


class ToolUpdate(BaseModel):
    """Every field optional; only what is sent is changed."""
    tool_number: Optional[int] = Field(default=None, ge=1, le=999)
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    tool_type: Optional[str] = None
    diameter_mm: Optional[float] = Field(default=None, gt=0, le=500)
    flutes: Optional[int] = Field(default=None, ge=1, le=24)
    corner_radius_mm: Optional[float] = Field(default=None, ge=0)
    flute_length_mm: Optional[float] = Field(default=None, gt=0)
    stickout_mm: Optional[float] = Field(default=None, gt=0)
    point_angle_deg: Optional[float] = Field(default=None, gt=0, lt=180)
    thread_pitch_mm: Optional[float] = Field(default=None, gt=0)
    material: Optional[str] = None
    coating: Optional[str] = Field(default=None, max_length=40)
    surface_speed_m_min: Optional[float] = Field(default=None, gt=0)
    feed_per_tooth_mm: Optional[float] = Field(default=None, gt=0)
    rated_for_material: Optional[str] = None
    max_doc_mm: Optional[float] = Field(default=None, gt=0)
    max_woc_mm: Optional[float] = Field(default=None, gt=0)
    fixed_rpm: Optional[int] = Field(default=None, gt=0, le=100000)
    fixed_feed_mm_min: Optional[float] = Field(default=None, gt=0)
    coolant: Optional[Literal["flood", "mist", "off"]] = None
    notes: Optional[str] = Field(default=None, max_length=500)


class ToolResponse(ToolBase):
    id: UUID
    library_id: UUID
    # Diameter in the library's display units, so an imperial crib reads in inches.
    diameter_display: float = 0.0
    display_units: str = "mm"

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------

class HoleSpec(BaseModel):
    x: float
    y: float
    diameter_mm: float = Field(gt=0)
    depth_mm: float = Field(gt=0)
    threaded: bool = False
    thread_pitch_mm: Optional[float] = Field(default=None, gt=0)


class PocketSpec(BaseModel):
    points: List[tuple[float, float]] = Field(min_length=3)
    depth_mm: float = Field(gt=0)
    label: str = ""


class ContourSpec(BaseModel):
    points: List[tuple[float, float]] = Field(min_length=3)
    depth_mm: float = Field(gt=0)
    side: Literal["outside", "inside"] = "outside"
    label: str = ""


class CamJobRequest(BaseModel):
    """Explicit features in machine coordinates: X right, Y up, Z0 at the top
    face with cuts running negative."""
    name: str = Field(default="part", max_length=200)
    library_id: UUID
    material: str = "aluminium"
    post_processor: PostName = "linuxcnc"
    output_units: Units = "mm"
    session_id: Optional[str] = Field(default=None, max_length=64)

    stock_length_mm: Optional[float] = Field(default=None, gt=0)
    stock_width_mm: Optional[float] = Field(default=None, gt=0)
    stock_height_mm: Optional[float] = Field(default=None, gt=0)

    safe_z_mm: float = Field(default=5.0, gt=0, le=200)
    clearance_z_mm: float = Field(default=25.0, gt=0, le=500)
    max_rpm: int = Field(default=12000, gt=0, le=100000)
    stepover_frac: float = Field(default=0.4, gt=0, le=1.0)
    stepdown_frac: float = Field(default=0.5, gt=0, le=2.0)
    finish_allowance_mm: float = Field(default=0.0, ge=0, le=5.0)
    spot_drill: bool = True

    holes: List[HoleSpec] = Field(default_factory=list)
    pockets: List[PocketSpec] = Field(default_factory=list)
    contours: List[ContourSpec] = Field(default_factory=list)

    @field_validator("clearance_z_mm")
    @classmethod
    def clearance_above_safe(cls, v: float, info) -> float:
        safe = (info.data or {}).get("safe_z_mm")
        if safe is not None and v < safe:
            raise ValueError("clearance_z_mm must be at least safe_z_mm")
        return v


class CamOperationSummary(BaseModel):
    name: str
    tool_number: int
    tool_name: str
    tool_diameter_mm: float
    rpm: int
    move_count: int


class CamJobResponse(BaseModel):
    id: UUID
    name: str
    status: str
    post_processor: str
    output_units: str
    operations: List[CamOperationSummary]
    warnings: List[str] = []
    gcode_lines: int = 0
    download_url: Optional[str] = None


class CamCapabilities(BaseModel):
    toolpaths_available: bool
    posts: List[str]
    tool_types: List[str]
    tool_materials: List[str]
    materials: List[str]
    reason: Optional[str] = None


# ---------------------------------------------------------------------------
# Feature recovery from a drawing
# ---------------------------------------------------------------------------

class ExtractedHole(BaseModel):
    x: float
    y: float
    diameter_mm: float
    diameters_mm: List[float]


class ExtractedProfile(BaseModel):
    label: str
    points: List[tuple[float, float]]
    width_mm: float
    height_mm: float
    min_corner_radius_mm: Optional[float] = None


class ExtractedSheet(BaseModel):
    """One sheet's recoverable geometry, already in machine coordinates.

    X right, Y up, origin at the main view's bottom-left corner. Depths are not
    recoverable from a plan view — they live in section views and callouts — so
    the caller supplies them.
    """
    index: int
    n_sheets: int
    units: Optional[str] = None
    scale_pts_per_unit: Optional[float] = None
    resolved: bool
    outline_width_mm: Optional[float] = None
    outline_height_mm: Optional[float] = None
    holes: List[ExtractedHole] = []
    profiles: List[ExtractedProfile] = []


class ExtractFeaturesResponse(BaseModel):
    sheets: List[ExtractedSheet]
    warnings: List[str] = []
