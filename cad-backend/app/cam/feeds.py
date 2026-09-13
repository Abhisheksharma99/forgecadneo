"""
Spindle speed and feed rate from a shop's own tool data.

The numbers a shop trusts live on its tools, rated against one reference
material. A job cutting something else scales those ratings by the ratio of the
two materials' machinability, which is the same arithmetic a machinist does off
a speeds-and-feeds chart.

Anything the tool pins explicitly (fixed_rpm, fixed_feed_mm_min) wins outright:
if a shop has settled on numbers for a cutter, the calculator does not overrule
them.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

# Relative cutting speed by workpiece material, aluminium = 1.0. These are
# deliberately conservative: too slow wastes time, too fast breaks tools.
MATERIAL_FACTORS = {
    "aluminium": 1.0,
    "aluminum": 1.0,
    "brass": 0.9,
    "bronze": 0.65,
    "copper": 0.7,
    "plastic": 1.4,
    "wood": 1.5,
    "mild-steel": 0.28,
    "steel": 0.25,
    "alloy-steel": 0.2,
    "tool-steel": 0.15,
    "stainless": 0.15,
    "cast-iron": 0.3,
    "titanium": 0.1,
    "inconel": 0.05,
}

# Fallback ratings when a tool carries none, by cutter material, for aluminium.
DEFAULT_SURFACE_SPEED_M_MIN = {"carbide": 250.0, "hss": 90.0, "cobalt": 120.0}
# Chip load scales with cutter diameter; this is per mm of diameter.
DEFAULT_CHIPLOAD_PER_MM = 0.008

# Below this the cut rubs instead of cutting and work-hardens the surface.
MIN_FEED_MM_MIN = 10.0


def material_factor(material: Optional[str]) -> float:
    """Machinability of `material` relative to aluminium."""
    if not material:
        return 1.0
    return MATERIAL_FACTORS.get(material.strip().lower(), 0.3)


@dataclass
class CuttingData:
    """Resolved spindle and feed for one tool on one material."""
    rpm: int
    feed_mm_min: float
    plunge_mm_min: float
    surface_speed_m_min: float
    feed_per_tooth_mm: float
    source: str  # "tool-fixed" | "tool-rated" | "estimated"

    @property
    def feed_in_min(self) -> float:
        return self.feed_mm_min / 25.4


def _rpm_from_surface_speed(surface_speed_m_min: float, diameter_mm: float) -> float:
    """RPM = surface speed / circumference, in consistent units."""
    if diameter_mm <= 0:
        raise ValueError("Tool diameter must be positive")
    return (surface_speed_m_min * 1000.0) / (math.pi * diameter_mm)


def compute_cutting_data(
    tool,
    material: str,
    max_rpm: int = 12000,
    min_rpm: int = 100,
) -> CuttingData:
    """Resolve spindle speed and feed for `tool` cutting `material`.

    `tool` is anything carrying the CamTool attributes — the ORM row, or a
    lightweight stand-in in tests.
    """
    diameter = float(getattr(tool, "diameter_mm", 0) or 0)
    if diameter <= 0:
        raise ValueError(f"Tool '{getattr(tool, 'name', '?')}' has no diameter")

    flutes = max(1, int(getattr(tool, "flutes", 2) or 2))
    tool_type = (getattr(tool, "tool_type", "endmill") or "endmill").lower()

    fixed_rpm = getattr(tool, "fixed_rpm", None)
    fixed_feed = getattr(tool, "fixed_feed_mm_min", None)

    # Scale the tool's rating from the material it was rated against to the one
    # actually being cut.
    rated_for = getattr(tool, "rated_for_material", "aluminium")
    scale = material_factor(material) / max(material_factor(rated_for), 1e-6)

    rated_ss = getattr(tool, "surface_speed_m_min", None)
    rated_fz = getattr(tool, "feed_per_tooth_mm", None)

    if rated_ss:
        surface_speed = float(rated_ss) * scale
        source = "tool-rated"
    else:
        tool_material = (getattr(tool, "material", "carbide") or "carbide").lower()
        base = DEFAULT_SURFACE_SPEED_M_MIN.get(tool_material, 120.0)
        surface_speed = base * material_factor(material)
        source = "estimated"

    if rated_fz:
        # Chip load is a property of the cutter and the chip it can clear; it
        # does not scale with cutting speed the way surface speed does.
        feed_per_tooth = float(rated_fz)
    else:
        feed_per_tooth = DEFAULT_CHIPLOAD_PER_MM * diameter
        source = "estimated" if source == "estimated" else source

    rpm = _rpm_from_surface_speed(surface_speed, diameter)
    if fixed_rpm:
        rpm = float(fixed_rpm)
        source = "tool-fixed"
    rpm = max(min_rpm, min(float(max_rpm), rpm))

    if tool_type == "tap":
        # Synchronised tapping: the tool must advance exactly one pitch per rev,
        # so the feed is not free to choose.
        pitch = float(getattr(tool, "thread_pitch_mm", 0) or 0)
        if pitch <= 0:
            raise ValueError(f"Tap '{getattr(tool, 'name', '?')}' has no thread pitch")
        # Taps are run slowly; the rated surface speed is for milling.
        rpm = max(min_rpm, min(rpm, 600.0))
        feed = rpm * pitch
        plunge = feed
    elif tool_type in ("drill", "spotdrill", "centerdrill", "reamer", "boring"):
        # Drills are fed per revolution, not per tooth per revolution.
        feed = rpm * feed_per_tooth * min(flutes, 2)
        plunge = feed
    else:
        feed = rpm * flutes * feed_per_tooth
        # Plunging is the weakest direction for an end mill.
        plunge = feed * 0.33

    if fixed_feed:
        feed = float(fixed_feed)
        plunge = feed * (1.0 if tool_type in ("tap", "drill") else 0.33)
        source = "tool-fixed"

    feed = max(MIN_FEED_MM_MIN, feed)
    plunge = max(MIN_FEED_MM_MIN, min(plunge, feed))

    return CuttingData(
        rpm=int(round(rpm)),
        feed_mm_min=round(feed, 1),
        plunge_mm_min=round(plunge, 1),
        surface_speed_m_min=round(surface_speed, 1),
        feed_per_tooth_mm=round(feed_per_tooth, 4),
        source=source,
    )


def peck_depth(tool, hole_depth_mm: float) -> Optional[float]:
    """Peck increment for a drilled hole, or None when it can go in one plunge.

    Rule of thumb: peck past 3x diameter, in increments of half a diameter so
    chips clear before they pack the flutes.
    """
    d = float(getattr(tool, "diameter_mm", 0) or 0)
    if d <= 0 or hole_depth_mm <= 3 * d:
        return None
    return round(d * 0.5, 3)
