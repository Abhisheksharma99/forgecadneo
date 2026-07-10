"""layout.py — P1.6 sheet layout, ISO 5455 scale selection, title block.

Converts a PartProjection into a SheetLayout:
- Picks the largest ISO 5455 scale that makes the third-angle slot-map grid
  fit inside the drawing area (frame minus title block) with dimension clearance.
- Scales ViewProjection geometry into sheet mm via scale_projection().
- Calls the dimensioner with value_scale=1/scale so labels read model-true sizes.
- Assembles PlacedView objects with offsets that translate view-local coords to
  sheet coords (origin bottom-left, Y up — SVG renderer flips Y on emit).
- Centers the whole content envelope (views + dim clearances + captions) in the
  drawing area both axes, eliminating the old bottom-left slack.
- Builds an ISO 7200-style title block.

Slot map (third-angle projection):
           col_LEFT | col_FRONT | col_RIGHT | col_BACK
  row_TOP:           [  TOP    ] [  ISO    ]
  row_MID: [ LEFT  ] [ FRONT  ] [ RIGHT   ] [ BACK  ]
  row_BOT:           [ BOTTOM ]

Only requested views occupy slots; column widths / row heights derive from
present views. Gutters between rows absorb captions of the lower row.

Public API
----------
LayoutOptions    – configuration dataclass
compute_layout   – main entry point → SheetLayout
scale_projection – helper (also used by renderers and tests)
"""

from __future__ import annotations

import datetime
from dataclasses import dataclass, field

from app.core.drawing.types import (
    CircleRecord,
    DimensionedView,
    PartProjection,
    PlacedView,
    Point2D,
    Polyline2D,
    SheetLayout,
    SheetSize,
    SHEET_DIMS,
    TextLabel,
    TitleBlock,
    ViewName,
    ViewProjection,
)
from app.core.drawing.dimensioner import (
    DimensionOptions,
    _DIM_OFFSET_FIRST,
    _DIM_OFFSET_STEP,
    _EXT_OVERSHOOT,
    dimension_part,
)

__all__ = [
    "LayoutOptions",
    "compute_layout",
    "scale_projection",
    "_DIM_ALLOW_RIGHT",
]


# ---------------------------------------------------------------------------
# ISO 5455 scale candidates (largest first: 10:1 down to 1:10)
# ---------------------------------------------------------------------------
_ISO_SCALES: list[float] = [10.0, 5.0, 2.0, 1.0, 0.5, 0.2, 0.1]

# Layout constants (sheet mm, NOT scaled with geometry)
_FRAME_MARGIN: float = 10.0          # border on all four sides
_TITLE_W: float = 120.0              # title block width (mm)
_TITLE_H: float = 24.0               # title block height (mm)
_GUTTER: float = 15.0                # gap between adjacent view bboxes

# Caption (view label) placed below the view bbox
_LABEL_HEIGHT: float = 5.0           # ISO text height for "FRONT"/"TOP"/etc.
_LABEL_GAP: float = 3.0              # gap between bbox bottom and label centre
# Vertical band a caption occupies below its clearance (gap + text height).
_CAPTION_BAND: float = _LABEL_GAP + _LABEL_HEIGHT  # 8 mm

# Dimension clearance derived from dimensioner constants.
_TEXT_HEIGHT_DEFAULT: float = 3.5    # ISO 3098 standard annotation text height
_DIM_ALLOW_BELOW: float = _DIM_OFFSET_FIRST + _EXT_OVERSHOOT + 2.0             # 12 mm
_DIM_ALLOW_LEFT: float = _DIM_OFFSET_FIRST + _EXT_OVERSHOOT + _TEXT_HEIGHT_DEFAULT  # 13.5 mm
_DIM_ALLOW_BELOW_2T: float = _DIM_ALLOW_BELOW + _DIM_OFFSET_STEP               # 19 mm
_DIM_ALLOW_LEFT_2T: float = _DIM_ALLOW_LEFT + _DIM_OFFSET_STEP                 # 20.5 mm

# Right clearance for the ladder callout (FIX 3).
# Ladder width ≈ ladder_x_gap + max_label_chars * char_width_mm
#              = 6 + 8 × 2.2 ≈ 23.6 mm  →  round up to 25 mm.
_DIM_ALLOW_RIGHT: float = 25.0  # mm reserved to the right of a view with Ø callouts


# ---------------------------------------------------------------------------
# Slot map — third-angle projection positions
# col: 0=LEFT, 1=FRONT/TOP/BOTTOM, 2=RIGHT/ISO, 3=BACK
# row: 0=BOTTOM, 1=MID, 2=TOP
# ---------------------------------------------------------------------------
_VIEW_SLOT: dict[ViewName, tuple[int, int]] = {
    ViewName.LEFT:   (0, 1),
    ViewName.FRONT:  (1, 1),
    ViewName.RIGHT:  (2, 1),
    ViewName.BACK:   (3, 1),
    ViewName.BOTTOM: (1, 0),
    ViewName.TOP:    (1, 2),
    ViewName.ISO:    (2, 2),
}

_VIEW_CAPTIONS: dict[ViewName, str] = {
    ViewName.FRONT:  "FRONT",
    ViewName.TOP:    "TOP",
    ViewName.BOTTOM: "BOTTOM",
    ViewName.RIGHT:  "RIGHT",
    ViewName.LEFT:   "LEFT",
    ViewName.BACK:   "BACK",
    ViewName.ISO:    "ISO",
}


# ---------------------------------------------------------------------------
# LayoutOptions
# ---------------------------------------------------------------------------

@dataclass
class LayoutOptions:
    """Options for compute_layout()."""
    sheet: SheetSize = SheetSize.A4
    views: list[ViewName] = field(
        default_factory=lambda: [
            ViewName.FRONT,
            ViewName.TOP,
            ViewName.RIGHT,
            ViewName.ISO,
        ]
    )
    include_hidden: bool = True
    include_dimensions: bool = True
    part_name: str = "Part"
    drawing_no: str = ""
    date_str: str = ""   # empty → today's ISO date


# ---------------------------------------------------------------------------
# scale_projection helper
# ---------------------------------------------------------------------------

def scale_projection(vp: ViewProjection, factor: float) -> ViewProjection:
    """Return a new ViewProjection with every coordinate multiplied by *factor*."""
    def _scale_pls(polylines: list[Polyline2D]) -> list[Polyline2D]:
        return [
            Polyline2D(points=[(x * factor, y * factor) for (x, y) in pl.points])
            for pl in polylines
        ]

    def _scale_circles(circles: list[CircleRecord]) -> list[CircleRecord]:
        return [
            CircleRecord(
                center=(c.center[0] * factor, c.center[1] * factor),
                radius=c.radius * factor,
                is_full_circle=c.is_full_circle,
                hidden=c.hidden,
            )
            for c in circles
        ]

    x0, y0, x1, y1 = vp.bbox
    return ViewProjection(
        view=vp.view,
        visible=_scale_pls(vp.visible),
        hidden=_scale_pls(vp.hidden),
        circles=_scale_circles(vp.circles),
        bbox=(x0 * factor, y0 * factor, x1 * factor, y1 * factor),
        source_kind=vp.source_kind,
    )


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _empty_vp(view: ViewName) -> ViewProjection:
    """Zero-size placeholder for a missing view."""
    return ViewProjection(
        view=view,
        visible=[],
        hidden=[],
        circles=[],
        bbox=(0.0, 0.0, 0.0, 0.0),
        source_kind="brep",
    )


def _drawing_area(sheet: SheetSize) -> tuple[float, float, float, float]:
    """Return (xmin, ymin, xmax, ymax) of the area available to place views.

    = frame interior, minus the title block height strip at the bottom.
    """
    w, h = SHEET_DIMS[sheet]
    fx0 = _FRAME_MARGIN
    fy0 = _FRAME_MARGIN
    fx1 = w - _FRAME_MARGIN
    fy1 = h - _FRAME_MARGIN
    da_y0 = fy0 + _TITLE_H
    return (fx0, da_y0, fx1, fy1)


def _format_scale_label(scale: float) -> str:
    if scale >= 1.0:
        n = int(round(scale))
        return f"{n}:1"
    d = int(round(1.0 / scale))
    return f"1:{d}"


# ---------------------------------------------------------------------------
# Slot-map geometry helpers
# ---------------------------------------------------------------------------

def _slot_col_row_maps(present: list[ViewName]) -> tuple[
    dict[int, list[ViewName]], dict[int, list[ViewName]]
]:
    """Return (col_views, row_views) dicts for the present views."""
    col_views: dict[int, list[ViewName]] = {}
    row_views: dict[int, list[ViewName]] = {}
    for vn in present:
        c, r = _VIEW_SLOT[vn]
        col_views.setdefault(c, []).append(vn)
        row_views.setdefault(r, []).append(vn)
    return col_views, row_views


def _slot_envelope(
    scaled: dict[ViewName, ViewProjection],
    present: list[ViewName],
    include_dims: bool,
    has_holes: bool,
) -> tuple[float, float]:
    """Return (total_w, total_h) of the full content envelope.

    The envelope includes:
    - all column widths + inter-column gutters
    - left dim clearance (for FRONT's vertical dims going left)
    - right ladder allowance per column that has Ø callouts (FIX 3)
    - all row heights + inter-row gutters (gutters absorb captions of lower rows)
    - bottom clearance (dim band + caption band for the lowest row)
    """
    allow_w = (_DIM_ALLOW_LEFT_2T if has_holes else _DIM_ALLOW_LEFT) if include_dims else 0.0
    allow_h = (_DIM_ALLOW_BELOW_2T if has_holes else _DIM_ALLOW_BELOW) if include_dims else 0.0

    col_views, row_views = _slot_col_row_maps(present)
    present_cols = sorted(col_views.keys())
    present_rows = sorted(row_views.keys())

    # Column widths include right ladder allowance for columns with circles (FIX 3)
    col_w: dict[int, float] = {}
    for c in present_cols:
        max_w = max(scaled[vn].width for vn in col_views[c])
        has_ladder = include_dims and any(bool(scaled[vn].circles) for vn in col_views[c])
        col_w[c] = max_w + (_DIM_ALLOW_RIGHT if has_ladder else 0.0)

    row_h = {r: max(scaled[vn].height for vn in row_views[r]) for r in present_rows}

    # Total column widths + inter-column gutters (only between present cols)
    total_inner_w = sum(col_w[c] for c in present_cols)
    if len(present_cols) > 1:
        total_inner_w += (len(present_cols) - 1) * _GUTTER

    # Row gutters:
    # MID→TOP gutter: must contain TOP/ISO captions (and their dim bands if holes).
    # BOT→MID gutter: must contain MID-row captions (FRONT etc. always have bottom dims).
    _top_band = (allow_h if has_holes else 0.0) + _CAPTION_BAND + 2.0
    gutter_mid_top = max(_GUTTER, _top_band)
    _bot_band = allow_h + _CAPTION_BAND + 2.0
    gutter_bot_mid = max(_GUTTER, _bot_band)

    total_inner_h = sum(row_h[r] for r in present_rows)
    for i in range(len(present_rows) - 1):
        r_low, r_high = present_rows[i], present_rows[i + 1]
        if r_low == 0 and r_high == 1:
            total_inner_h += gutter_bot_mid   # BOTTOM→MID
        elif r_low == 1 and r_high == 2:
            total_inner_h += gutter_mid_top   # MID→TOP
        else:
            total_inner_h += _GUTTER

    # Clearances added outside the inner grid
    total_w = total_inner_w + allow_w           # left clearance for FRONT's left dims
    total_h = total_inner_h + allow_h + _CAPTION_BAND  # bottom clearance

    return total_w, total_h


def _choose_scale(
    part: PartProjection,
    da_w: float,
    da_h: float,
    include_dims: bool,
    requested_views: list[ViewName],
) -> float:
    """Pick the largest ISO 5455 scale that makes the slot-map grid fit."""
    raw = {v.view: v for v in part.views}
    has_holes = any(c.is_full_circle for v in part.views for c in v.circles)

    for s in _ISO_SCALES:
        scaled = {vn: scale_projection(raw.get(vn) or _empty_vp(vn), s) for vn in requested_views}
        tw, th = _slot_envelope(scaled, requested_views, include_dims, has_holes)
        if tw <= da_w and th <= da_h:
            return s

    raise ValueError(
        f"Part too large for sheet even at 1:10 scale "
        f"(drawing area {da_w:.1f}×{da_h:.1f} mm). "
        "Try a larger sheet (A3) or reduce the model size."
    )


# ---------------------------------------------------------------------------
# Title block builder
# ---------------------------------------------------------------------------

def _make_title_block(
    frame: tuple[float, float, float, float],
    part_name: str,
    drawing_no: str,
    scale_label: str,
    date_str: str,
) -> TitleBlock:
    """Build a 120×24 mm ISO 7200-style title block anchored bottom-right of frame."""
    fx0, fy0, fx1, fy1 = frame
    tbx0 = fx1 - _TITLE_W
    tby0 = fy0
    tbx1 = fx1
    tby1 = fy0 + _TITLE_H

    row_h = _TITLE_H / 3.0
    col2_x = tbx0 + 75.0
    sym_x  = tbx0 + 100.0

    top_cy = tby0 + 2.5 * row_h
    mid_cy = tby0 + 1.5 * row_h
    bot_cy = tby0 + 0.5 * row_h

    lines: list[tuple[Point2D, Point2D]] = [
        ((tbx0, tby0), (tbx1, tby0)),
        ((tbx1, tby0), (tbx1, tby1)),
        ((tbx1, tby1), (tbx0, tby1)),
        ((tbx0, tby1), (tbx0, tby0)),
        ((tbx0, tby0 + row_h),     (sym_x, tby0 + row_h)),
        ((tbx0, tby0 + 2 * row_h), (sym_x, tby0 + 2 * row_h)),
        ((col2_x, tby0), (col2_x, tby1)),
        ((sym_x,  tby0), (sym_x,  tby1)),
    ]

    t_left_x  = sym_x + 2.0
    t_right_x = sym_x + 11.0
    trap_points = [
        (t_left_x,  tby0 + 2.0),
        (t_right_x, tby0 + 3.5),
        (t_right_x, tby1 - 3.5),
        (t_left_x,  tby1 - 2.0),
    ]
    lines += [
        (trap_points[0], trap_points[1]),
        (trap_points[1], trap_points[2]),
        (trap_points[2], trap_points[3]),
        (trap_points[3], trap_points[0]),
    ]

    sym_cx = sym_x + 18.0
    sym_cy = (tby0 + tby1) / 2.0
    circles: list[tuple[Point2D, float]] = [
        ((sym_cx, sym_cy), 4.5),
        ((sym_cx, sym_cy), 2.0),
    ]

    texts: list[TextLabel] = [
        TextLabel(position=(tbx0 + 3.0, top_cy),      text=part_name or "Part", height_mm=5.0, anchor="start"),
        TextLabel(position=(col2_x + 3.0, top_cy + 1.5), text=f"DRG: {drawing_no or '—'}", height_mm=3.0, anchor="start"),
        TextLabel(position=(col2_x + 3.0, top_cy - 1.5), text=f"Scale {scale_label}",         height_mm=3.5, anchor="start"),
        TextLabel(position=(tbx0 + 3.0, mid_cy),      text="TOL ±0.5 UNLESS NOTED",           height_mm=3.0, anchor="start"),
        TextLabel(position=(col2_x + 3.0, mid_cy + 2.5), text="Units: mm",                    height_mm=3.0, anchor="start"),
        TextLabel(position=(col2_x + 3.0, mid_cy),    text="Material: —",                     height_mm=3.0, anchor="start"),
        TextLabel(position=(col2_x + 3.0, mid_cy - 2.5), text="Sheet: 1/1",                  height_mm=3.0, anchor="start"),
        TextLabel(position=(tbx0 + 3.0, bot_cy + 1.5), text="ForgeCadNeo",                   height_mm=3.5, anchor="start"),
        TextLabel(position=(tbx0 + 3.0, bot_cy - 1.5), text=date_str,                        height_mm=3.0, anchor="start"),
    ]

    return TitleBlock(lines=lines, texts=texts, circles=circles)


# ---------------------------------------------------------------------------
# View placement helper
# ---------------------------------------------------------------------------

def _view_below_band(dv: DimensionedView) -> float:
    """Vertical clearance a view needs below its bbox: linear-h dims + caption.

    Measured from the actual lowest dimension line (lines[2] of a linear-h
    entity) so hole-location dims stacked to tier 3+ are fully accounted for.
    """
    below = 0.0
    h_dims = [d for d in dv.dimensions if d.kind == "linear-h"]
    if h_dims:
        vp_ymin = dv.projection.bbox[1]
        min_dim_y = min(d.lines[2][0][1] for d in h_dims)
        below = (vp_ymin - min_dim_y) + _EXT_OVERSHOOT + 2.0
    return below + _CAPTION_BAND


def _view_left_band(dv: DimensionedView) -> float:
    """Horizontal clearance a view needs left of its bbox from linear-v dims."""
    v_dims = [d for d in dv.dimensions if d.kind == "linear-v"]
    if not v_dims:
        return 0.0
    vp_xmin = dv.projection.bbox[0]
    min_dim_x = min(d.lines[2][0][0] for d in v_dims)
    return (vp_xmin - min_dim_x) + _EXT_OVERSHOOT + 2.0


def _place_view(
    scaled_dv: DimensionedView,
    sheet_bbox_x: float,
    sheet_bbox_y: float,
    caption: str,
    below_clearance: float = 0.0,
) -> PlacedView:
    """Wrap a DimensionedView with a sheet offset and a caption label."""
    vp = scaled_dv.projection
    bx0, by0, bx1, by1 = vp.bbox

    offset: Point2D = (sheet_bbox_x - bx0, sheet_bbox_y - by0)

    label_cx = sheet_bbox_x + vp.width / 2.0
    label_cy = sheet_bbox_y - (below_clearance + _LABEL_GAP + _LABEL_HEIGHT / 2.0)
    label = TextLabel(
        position=(label_cx, label_cy),
        text=caption,
        height_mm=_LABEL_HEIGHT,
        rotation_deg=0.0,
        anchor="middle",
    )

    return PlacedView(view=scaled_dv, offset=offset, label=label)


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

def compute_layout(
    part: PartProjection,
    options: LayoutOptions | None = None,
) -> SheetLayout:
    """Convert a PartProjection into a renderer-ready SheetLayout.

    Pipeline
    --------
    1. Determine the drawing area (frame interior minus the title-block strip).
    2. Pick the largest ISO 5455 scale that makes the slot-map third-angle grid
       fit inside the drawing area with dimension line clearance.
    3. Scale all ViewProjection objects into sheet mm.
    4. Dimension the scaled projections with value_scale=1/scale.
    5. Compute slot-map positions; CENTER the envelope in the drawing area.
    6. Build title block.
    7. Return SheetLayout.
    """
    if options is None:
        options = LayoutOptions()

    date_str = options.date_str or datetime.date.today().isoformat()

    # --- Sheet geometry ---
    w, h = SHEET_DIMS[options.sheet]
    frame = (_FRAME_MARGIN, _FRAME_MARGIN, w - _FRAME_MARGIN, h - _FRAME_MARGIN)
    da_x0, da_y0, da_x1, da_y1 = _drawing_area(options.sheet)
    da_w = da_x1 - da_x0
    da_h = da_y1 - da_y0

    # --- Scale selection ---
    scale = _choose_scale(part, da_w, da_h, options.include_dimensions, options.views)
    scale_label  = _format_scale_label(scale)
    value_scale  = 1.0 / scale

    # --- Scale view projections ---
    raw: dict[ViewName, ViewProjection] = {v.view: v for v in part.views}

    def _get_scaled(vn: ViewName) -> ViewProjection:
        return scale_projection(raw.get(vn) or _empty_vp(vn), scale)

    scaled: dict[ViewName, ViewProjection] = {vn: _get_scaled(vn) for vn in options.views}

    # --- Dimension scaled views ---
    has_holes = any(c.is_full_circle for v in part.views for c in v.circles)
    if options.include_dimensions:
        dim_opts = DimensionOptions(
            include_overall=True,
            include_circles=True,
            text_height=_TEXT_HEIGHT_DEFAULT,
        )
        scaled_part = PartProjection(
            views=[scaled[vn] for vn in options.views],
            bbox3d=part.bbox3d,
            source_kind=part.source_kind,
        )
        dv_list = dimension_part(scaled_part, dim_opts, value_scale=value_scale)
    else:
        dv_list = [
            DimensionedView(projection=scaled[vn], dimensions=[])
            for vn in options.views
        ]

    dv_map: dict[ViewName, DimensionedView] = {dv.projection.view: dv for dv in dv_list}

    # --- Slot-map column/row geometry ---
    present = options.views
    col_views, row_views = _slot_col_row_maps(present)
    present_cols = sorted(col_views.keys())
    present_rows = sorted(row_views.keys())

    # Column widths: include right ladder allowance per column with circles (FIX 3)
    col_w: dict[int, float] = {}
    for c in present_cols:
        max_w = max(scaled[vn].width for vn in col_views[c])
        has_ladder = options.include_dimensions and any(
            bool(scaled[vn].circles) for vn in col_views[c]
        )
        col_w[c] = max_w + (_DIM_ALLOW_RIGHT if has_ladder else 0.0)

    row_h = {r: max(scaled[vn].height for vn in row_views[r]) for r in present_rows}

    # Actual per-row/per-column clearance bands measured from the dims we just
    # built.  The fixed 2-tier estimates (_DIM_ALLOW_*_2T) under-reserve when
    # hole-location dims stack to tier 3+ (e.g. TOP view with two hole groups),
    # which pushed captions into the row below.
    row_band = {
        r: max((_view_below_band(dv_map[vn]) for vn in row_views[r] if vn in dv_map),
               default=_CAPTION_BAND)
        for r in present_rows
    }
    col_band = {
        c: max((_view_left_band(dv_map[vn]) for vn in col_views[c] if vn in dv_map),
               default=0.0)
        for c in present_cols
    }

    # Gutter above MID / BOT rows must absorb the hang-down (dims + caption)
    # of the row ABOVE it.
    gutter_mid_top = max(_GUTTER, row_band.get(2, 0.0) + 2.0)
    gutter_bot_mid = max(_GUTTER, row_band.get(1, 0.0) + 2.0)

    # Column x positions relative to col_x_origin (left edge of leftmost col);
    # the gutter left of a column absorbs that column's left-hanging dims.
    col_x_rel: dict[int, float] = {}
    cx = 0.0
    for i, c in enumerate(present_cols):
        if i > 0:
            cx += max(_GUTTER, col_band[c] + 2.0)
        col_x_rel[c] = cx
        cx += col_w[c]
    total_inner_w = cx

    # Row y positions relative to row_y_origin (bottom edge of lowest row)
    row_y_rel: dict[int, float] = {}
    ry = 0.0
    for i, r in enumerate(present_rows):
        if i > 0:
            r_prev = present_rows[i - 1]
            if r_prev == 0 and r == 1:
                ry += gutter_bot_mid   # BOTTOM → MID
            elif r_prev == 1 and r == 2:
                ry += gutter_mid_top   # MID → TOP
            else:
                ry += _GUTTER
        row_y_rel[r] = ry
        ry += row_h[r]
    total_inner_h = ry

    # Clearances (envelope extends beyond inner grid on left and bottom)
    allow_w = col_band[present_cols[0]]
    bottom_band = row_band[present_rows[0]]
    total_env_w = total_inner_w + allow_w
    total_env_h = total_inner_h + bottom_band

    # Center the envelope in the drawing area
    da_cx = (da_x0 + da_x1) / 2.0
    da_cy = (da_y0 + da_y1) / 2.0

    # The envelope's left edge is at: col_x_origin - allow_w  →  center = left + total/2
    # So: col_x_origin - allow_w = da_cx - total_env_w/2
    col_x_origin = da_cx - total_env_w / 2.0 + allow_w

    # The envelope's bottom edge is at: row_y_origin - bottom_band
    row_y_origin = da_cy - total_env_h / 2.0 + bottom_band

    # --- Assemble PlacedViews ---
    placed_views: list[PlacedView] = []
    for vn in present:
        dv = dv_map.get(vn)
        if dv is None:
            continue
        c, r = _VIEW_SLOT[vn]
        sx = col_x_origin + col_x_rel[c]
        sy = row_y_origin + row_y_rel[r]

        # Caption drop (FIX 3.5a): derive clearance from the actual lowest dim-line
        # y position so hole-location dims at higher tiers (tier 3, 4, …) are
        # correctly accounted for.  d.lines[2][0][1] is the dim-line y coordinate
        # (the third segment in a linear-h entity, always below the view bbox).
        h_dims = [d for d in dv.dimensions if d.kind == "linear-h"]
        below = 0.0
        if h_dims:
            vp_ymin = dv.projection.bbox[1]
            min_dim_y = min(d.lines[2][0][1] for d in h_dims)
            # depth = how far below bbox bottom the lowest dim line sits (> 0)
            depth = vp_ymin - min_dim_y
            below = depth + _EXT_OVERSHOOT + 2.0

        placed_views.append(
            _place_view(dv, sx, sy, _VIEW_CAPTIONS.get(vn, str(vn)), below_clearance=below)
        )

    # --- Title block ---
    title_block = _make_title_block(
        frame,
        options.part_name,
        options.drawing_no,
        scale_label,
        date_str,
    )

    return SheetLayout(
        sheet=options.sheet,
        width=w,
        height=h,
        scale=scale,
        scale_label=scale_label,
        frame=frame,
        views=placed_views,
        title_block=title_block,
    )
