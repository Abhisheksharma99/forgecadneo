"""SVG renderer for 2D drawing sheets (Feature A, P1.7).

Public API:
    render_svg(layout: SheetLayout) -> str

Coordinate convention: sheet origin BOTTOM-LEFT, Y UP (same as DXF/math).
SVG Y axis points DOWN, so we flip on emit:
    y_svg = layout.height - y_sheet

Rotation convention: sheet angles are CCW-positive (math convention).
SVG rotations are CW-positive.  Flipping Y also mirrors the rotation direction,
so we negate: svg_rot = -sheet_rot_deg.  This means a +90° sheet label
(vertical, base-right) becomes rotate(-90°) in SVG and reads bottom-up.

Groups (id / class):
    visible      fcn-visible   — all views' visible polylines (offset applied)
    hidden       fcn-hidden    — all views' hidden polylines  (dashed)
    dimensions   fcn-dim       — dim lines, arrows, dim text
    annotations  fcn-annot     — view caption labels + drawing frame rect
    titleblock   fcn-title     — title block lines + texts
"""
from __future__ import annotations

import svgwrite
import svgwrite.container

from app.core.drawing.types import (
    PlacedView,
    Polyline2D,
    SheetLayout,
    TextLabel,
)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _fy(y: float, sheet_height: float) -> float:
    """Convert sheet Y (up) to SVG Y (down)."""
    return sheet_height - y


def _fpt(
    pt: tuple[float, float], sheet_height: float
) -> tuple[float, float]:
    """Flip a single (x, y) point from sheet space to SVG space."""
    return (pt[0], sheet_height - pt[1])


def _fpt_offset(
    pt: tuple[float, float],
    offset: tuple[float, float],
    sheet_height: float,
) -> tuple[float, float]:
    """Apply view offset then flip Y."""
    return _fpt((pt[0] + offset[0], pt[1] + offset[1]), sheet_height)


def _svg_rotation(label: TextLabel, sheet_height: float) -> str | None:
    """Return an SVG transform="rotate(...)" string or None."""
    if label.rotation_deg == 0.0:
        return None
    cx = label.position[0]
    cy_svg = _fy(label.position[1], sheet_height)
    # Negate: sheet CCW → SVG CW flip
    svg_rot = -label.rotation_deg
    return f"rotate({svg_rot:.4g} {cx:.6g} {cy_svg:.6g})"


def _add_text(
    group: svgwrite.container.Group,
    dwg: svgwrite.Drawing,
    label: TextLabel,
    sheet_height: float,
) -> None:
    """Add a TextLabel to an SVG group."""
    x = label.position[0]
    y_svg = _fy(label.position[1], sheet_height)
    attrs: dict = {}
    rot = _svg_rotation(label, sheet_height)
    if rot is not None:
        attrs["transform"] = rot
    group.add(
        dwg.text(
            label.text,
            insert=(x, y_svg),
            font_size=label.height_mm,
            font_family="ui-monospace, monospace",
            text_anchor=label.anchor,
            **attrs,
        )
    )


def _add_polylines(
    group: svgwrite.container.Group,
    dwg: svgwrite.Drawing,
    polylines: list[Polyline2D],
    offset: tuple[float, float],
    sheet_height: float,
    stroke_width: float,
    stroke_dasharray: str | None,
) -> None:
    """Emit a list of Polyline2D as SVG <polyline> elements."""
    for pl in polylines:
        pts = [_fpt_offset(p, offset, sheet_height) for p in pl.points]
        extra: dict = {}
        if stroke_dasharray is not None:
            extra["stroke_dasharray"] = stroke_dasharray
        group.add(
            dwg.polyline(
                points=pts,
                fill="none",
                stroke="black",
                stroke_width=stroke_width,
                **extra,
            )
        )


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def render_svg(layout: SheetLayout) -> str:
    """Render a SheetLayout to an SVG string.

    Parameters
    ----------
    layout:
        A fully assembled SheetLayout (output of layout.py).

    Returns
    -------
    str
        UTF-8 SVG document.
    """
    W: float = layout.width
    H: float = layout.height

    # Use :.6g to strip trailing zeros (e.g. 297.0 → "297", 210.0 → "210").
    dwg = svgwrite.Drawing(
        size=(f"{W:.6g}mm", f"{H:.6g}mm"),
        viewBox=f"0 0 {W:.6g} {H:.6g}",
    )

    # Five mandatory top-level groups — frontend toggles them by id.
    g_visible = dwg.g(id="visible",     class_="fcn-visible")
    g_hidden  = dwg.g(id="hidden",      class_="fcn-hidden")
    g_dim     = dwg.g(id="dimensions",  class_="fcn-dim")
    g_annot   = dwg.g(id="annotations", class_="fcn-annot")
    g_title   = dwg.g(id="titleblock",  class_="fcn-title")

    # -----------------------------------------------------------------------
    # Per-view geometry
    # -----------------------------------------------------------------------
    for placed in layout.views:
        off = placed.offset
        proj = placed.view.projection

        # Visible polylines: stroke 0.5, solid black
        _add_polylines(g_visible, dwg, proj.visible, off, H, 0.5, None)

        # Hidden polylines: ISO 128 weight 0.35, DASHED
        _add_polylines(
            g_hidden, dwg, proj.hidden, off, H, 0.35, "3.5,1.5"
        )

        # Dimensions
        for dim in placed.view.dimensions:
            ox, oy = off

            # Extension + dimension lines; centerlines use dashdot stroke
            if dim.linetype == "dashdot":
                line_sw = 0.25
                line_dash = "6,1.2,1.2,1.2"
            else:
                line_sw = 0.25
                line_dash = None

            for p0, p1 in dim.lines:
                s = _fpt((p0[0] + ox, p0[1] + oy), H)
                e = _fpt((p1[0] + ox, p1[1] + oy), H)
                extra: dict = {}
                if line_dash:
                    extra["stroke_dasharray"] = line_dash
                g_dim.add(
                    dwg.line(
                        start=s,
                        end=e,
                        stroke="black",
                        stroke_width=line_sw,
                        fill="none",
                        **extra,
                    )
                )

            # Filled arrowhead polygons
            for arrow in dim.arrows:
                pts = [_fpt((p[0] + ox, p[1] + oy), H) for p in arrow]
                g_dim.add(
                    dwg.polygon(points=pts, fill="black", stroke="none")
                )

            # Dimension text label (position is view-local → apply offset)
            if dim.label is not None:
                shifted = TextLabel(
                    position=(
                        dim.label.position[0] + ox,
                        dim.label.position[1] + oy,
                    ),
                    text=dim.label.text,
                    height_mm=dim.label.height_mm,
                    rotation_deg=dim.label.rotation_deg,
                    anchor=dim.label.anchor,
                )
                _add_text(g_dim, dwg, shifted, H)

        # View caption (already in sheet coords)
        _add_text(g_annot, dwg, placed.label, H)

    # -----------------------------------------------------------------------
    # Drawing frame rect (layout.frame = xmin, ymin, xmax, ymax, sheet coords)
    # -----------------------------------------------------------------------
    fx0, fy0, fx1, fy1 = layout.frame
    # Sheet y1 is the top edge; in SVG that becomes the smaller y coordinate.
    g_annot.add(
        dwg.rect(
            insert=(fx0, _fy(fy1, H)),
            size=(fx1 - fx0, fy1 - fy0),
            fill="none",
            stroke="black",
            stroke_width=0.25,
        )
    )

    # -----------------------------------------------------------------------
    # Title block
    # -----------------------------------------------------------------------
    for p0, p1 in layout.title_block.lines:
        g_title.add(
            dwg.line(
                start=_fpt(p0, H),
                end=_fpt(p1, H),
                stroke="black",
                stroke_width=0.25,
                fill="none",
            )
        )
    for lbl in layout.title_block.texts:
        _add_text(g_title, dwg, lbl, H)
    # Third-angle projection symbol circles (stored as (center, radius) pairs)
    for (cx, cy), r in layout.title_block.circles:
        g_title.add(
            dwg.circle(
                center=(cx, _fy(cy, H)),
                r=r,
                fill="none",
                stroke="black",
                stroke_width=0.25,
            )
        )

    # -----------------------------------------------------------------------
    # Assemble document
    # -----------------------------------------------------------------------
    dwg.add(g_visible)
    dwg.add(g_hidden)
    dwg.add(g_dim)
    dwg.add(g_annot)
    dwg.add(g_title)

    return dwg.tostring()
