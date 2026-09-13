"""
CAM models: a shop's own tool library, and the milling jobs run against it.

A machine shop's tool crib is specific to that shop — the tools it actually
owns, at the stickouts it runs them, with the feeds and speeds it trusts.
Toolpaths are only useful if they come from those tools, so the library is
per-user data, not a shipped table.

Everything is stored SI (mm, m/min, mm/tooth). `CamToolLibrary.units` records
how the owner prefers to read it back, so an imperial shop round-trips inches
without the stored values ever becoming ambiguous.
"""
from sqlalchemy import (
    Column, String, Integer, Float, DateTime, ForeignKey, Boolean, UniqueConstraint
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
import uuid

from app.core.database import Base


# Cutter geometries the toolpath generator knows how to drive.
TOOL_TYPES = (
    "endmill",    # square end
    "ballmill",   # full radius
    "bullnose",   # corner radius
    "facemill",
    "drill",
    "spotdrill",
    "centerdrill",
    "tap",
    "chamfer",
    "reamer",
    "boring",
)

TOOL_MATERIALS = ("carbide", "hss", "cobalt", "ceramic", "diamond")


class CamToolLibrary(Base):
    """A named tool crib belonging to one user."""
    __tablename__ = "forgecad_cam_tool_libraries"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(120), nullable=False)
    description = Column(String(500), nullable=True)
    # Display preference only — stored values are always mm / m·min⁻¹.
    units = Column(String(8), nullable=False, default="mm")
    is_default = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint("user_id", "name", name="uq_cam_library_user_name"),
    )


class CamTool(Base):
    """One physical cutter, as the shop actually runs it."""
    __tablename__ = "forgecad_cam_tools"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    library_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_cam_tool_libraries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Pocket / turret number the post emits as T<n>.
    tool_number = Column(Integer, nullable=False)
    name = Column(String(120), nullable=False)
    tool_type = Column(String(20), nullable=False)

    diameter_mm = Column(Float, nullable=False)
    flutes = Column(Integer, nullable=False, default=2)
    corner_radius_mm = Column(Float, nullable=False, default=0.0)
    flute_length_mm = Column(Float, nullable=True)
    # Overhang from the holder. Bounds how deep a cut can be taken safely.
    stickout_mm = Column(Float, nullable=True)
    # Drills and spot drills: full included angle (118°, 135°, 90°).
    point_angle_deg = Column(Float, nullable=True)
    # Taps only: pitch in mm (a 10-32 UNF tap is 25.4/32 = 0.794).
    thread_pitch_mm = Column(Float, nullable=True)

    material = Column(String(20), nullable=False, default="carbide")
    coating = Column(String(40), nullable=True)

    # Cutting data as the shop rates this tool, for the reference material below.
    surface_speed_m_min = Column(Float, nullable=True)
    feed_per_tooth_mm = Column(Float, nullable=True)
    rated_for_material = Column(String(40), nullable=False, default="aluminium")
    max_doc_mm = Column(Float, nullable=True)
    max_woc_mm = Column(Float, nullable=True)
    # Fixed spindle/feed overrides; when set they win over the computed values.
    fixed_rpm = Column(Integer, nullable=True)
    fixed_feed_mm_min = Column(Float, nullable=True)
    coolant = Column(String(20), nullable=False, default="flood")

    notes = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint("library_id", "tool_number", name="uq_cam_tool_number"),
    )


class CamJob(Base):
    """One CAM run: a part, a stock, a library and the G-code that came out."""
    __tablename__ = "forgecad_cam_jobs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # The CAD session this job was generated from, when there is one.
    session_id = Column(String(64), nullable=True, index=True)
    library_id = Column(
        UUID(as_uuid=True),
        ForeignKey("forgecad_cam_tool_libraries.id", ondelete="SET NULL"),
        nullable=True,
    )

    name = Column(String(200), nullable=False)
    material = Column(String(40), nullable=False, default="aluminium")

    stock_length_mm = Column(Float, nullable=True)
    stock_width_mm = Column(Float, nullable=True)
    stock_height_mm = Column(Float, nullable=True)
    # Where the post puts G54 X0 Y0 Z0 relative to the stock.
    wcs_origin = Column(String(20), nullable=False, default="top-left")

    post_processor = Column(String(30), nullable=False, default="linuxcnc")
    safe_height_mm = Column(Float, nullable=False, default=5.0)
    clearance_height_mm = Column(Float, nullable=False, default=15.0)

    status = Column(String(20), nullable=False, default="pending")
    error_message = Column(String(1000), nullable=True)
    # Per-operation record: type, tool, depths, estimated time.
    operations = Column(JSONB, nullable=True)
    gcode_path = Column(String(500), nullable=True)
    estimated_minutes = Column(Float, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
