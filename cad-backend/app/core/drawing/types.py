"""Shared data contract for the 2D drawing engine (Feature A, FLIP_FEATURE_PLAN.md).

All coordinates are millimetres in model scale. Each view has its own local 2D
coordinate system as produced by HLR projection; sheet placement and scaling
happen later in layout.py. This module must stay dependency-free (no OCC
imports) so the dimensioner and renderers can be tested without a geometry
kernel.
"""

from dataclasses import dataclass, field
from enum import Enum


class ViewName(str, Enum):
    FRONT  = "front"   # viewed from -Y, X right, Z up
    TOP    = "top"     # viewed from +Z, X right, Y up (slot: above FRONT)
    BOTTOM = "bottom"  # viewed from -Z, X right, -Y up (slot: below FRONT)
    RIGHT  = "right"   # viewed from +X, -Y right, Z up
    LEFT   = "left"    # viewed from -X, -Y right, Z up (slot: left of FRONT)
    BACK   = "back"    # viewed from +Y, -X right, Z up (slot: right of RIGHT)
    ISO    = "iso"     # viewed from (1,-1,1) normalized, Z up (slot: above RIGHT)


Point2D = tuple[float, float]


@dataclass
class Polyline2D:
    points: list[Point2D]

    @property
    def is_closed(self) -> bool:
        return len(self.points) > 2 and self.points[0] == self.points[-1]


@dataclass
class CircleRecord:
    """A projected edge that is a true circle in the view plane.

    Only recorded when the source circular edge's axis is parallel to the
    projection direction (it projects as a circle, not an ellipse). Used by
    the dimensioner for diameter/radius callouts and center marks; the same
    edge also appears discretized in visible/hidden polylines for rendering.
    """
    center: Point2D
    radius: float
    is_full_circle: bool
    hidden: bool


@dataclass
class ViewProjection:
    view: ViewName
    visible: list[Polyline2D]
    hidden: list[Polyline2D]
    circles: list[CircleRecord]
    bbox: tuple[float, float, float, float]  # xmin, ymin, xmax, ymax (view-local)
    source_kind: str  # 'brep' | 'mesh'

    @property
    def width(self) -> float:
        return self.bbox[2] - self.bbox[0]

    @property
    def height(self) -> float:
        return self.bbox[3] - self.bbox[1]


@dataclass
class PartProjection:
    views: list[ViewProjection]
    # model-space bounds: xmin, ymin, zmin, xmax, ymax, zmax
    bbox3d: tuple[float, float, float, float, float, float]
    source_kind: str  # 'brep' | 'mesh'

    def get(self, view: ViewName) -> "ViewProjection | None":
        return next((v for v in self.views if v.view == view), None)


@dataclass
class TextLabel:
    position: Point2D
    text: str
    height_mm: float = 3.5           # ISO 3098 standard text height
    rotation_deg: float = 0.0
    anchor: str = "middle"           # 'start' | 'middle' | 'end'


@dataclass
class DimensionEntity:
    """Renderer-ready dimension: primitive segments, filled arrowheads, label.

    kind: 'linear-h' | 'linear-v' | 'diameter' | 'radius' | 'center-mark'
          | 'centerline'  — ISO 128 dash-dot centerline through a circle center
    lines: extension + dimension + leader lines as 2-point segments
    arrows: filled polygons (triangles), each a closed point list
    linetype: 'solid' | 'dashdot' — stroke style for renderers; centerline
              entities use 'dashdot' (SVG stroke-dasharray "6,1.2,1.2,1.2",
              DXF CENTER linetype on the CENTER layer)

    All positions (lines, arrows, label.position) are VIEW-LOCAL, in the same
    coordinate space as the ViewProjection they annotate — renderers must add
    PlacedView.offset to map them onto the sheet. value_mm and the label text
    are always model-true regardless of geometry scale (see value_scale in
    dimensioner.py).
    """
    kind: str
    value_mm: float
    lines: list[tuple[Point2D, Point2D]] = field(default_factory=list)
    arrows: list[list[Point2D]] = field(default_factory=list)
    label: "TextLabel | None" = None
    linetype: str = "solid"  # 'solid' | 'dashdot'


@dataclass
class DimensionedView:
    projection: ViewProjection
    dimensions: list[DimensionEntity]


# --- Sheet layout (layout.py output, consumed by renderers) -----------------
#
# Sheet coordinate system: origin at the BOTTOM-LEFT of the sheet, X right,
# Y UP (math convention; DXF-native). The SVG renderer flips Y on emit.
# All geometry inside PlacedView.view is ALREADY scaled to sheet millimetres;
# annotation sizes (text height, arrows, offsets) are sheet-true (unscaled).
# Dimension label VALUES always show true model dimensions regardless of scale.


class SheetSize(str, Enum):
    A4 = "A4"  # 297 x 210 mm landscape
    A3 = "A3"  # 420 x 297 mm landscape


SHEET_DIMS: dict[SheetSize, tuple[float, float]] = {
    SheetSize.A4: (297.0, 210.0),
    SheetSize.A3: (420.0, 297.0),
}


@dataclass
class PlacedView:
    view: DimensionedView       # geometry pre-scaled to sheet mm
    offset: Point2D             # add to view-local coords -> sheet coords
    label: TextLabel            # view caption ("FRONT"), already in sheet coords


@dataclass
class TitleBlock:
    lines: list[tuple[Point2D, Point2D]]  # border + field dividers, sheet coords
    texts: list[TextLabel]                # field labels/values, sheet coords
    circles: list[tuple[Point2D, float]] = field(default_factory=list)  # (center, radius) for 3P symbol


@dataclass
class SheetLayout:
    sheet: SheetSize
    width: float                # sheet mm
    height: float
    scale: float                # geometry scale factor (0.5 == "1:2")
    scale_label: str            # "1:2", "1:1", "2:1", ...
    frame: tuple[float, float, float, float]  # drawing frame: xmin, ymin, xmax, ymax
    views: list[PlacedView]
    title_block: TitleBlock
