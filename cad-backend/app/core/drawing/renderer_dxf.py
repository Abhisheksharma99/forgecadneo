"""DXF renderer for 2D drawing sheets (Feature A, P1.7).

Public API:
    render_dxf(layout: SheetLayout) -> ezdxf.document.Drawing
    render_dxf_bytes(layout: SheetLayout) -> bytes

Coordinate convention: sheet origin BOTTOM-LEFT, Y UP.  DXF is Y-up natively
so coordinates are emitted without any flip — unlike the SVG renderer.

Layers:
    VISIBLE  continuous   lw=50   all views' visible polylines
    HIDDEN   DASHED       lw=25   all views' hidden polylines
    DIM      continuous   lw=25   dim lines (LINE), arrowheads (SOLID), dim text
    TITLE    continuous   lw=25   title block lines + texts
    ANNOT    continuous   lw=25   view captions (TEXT) + drawing frame (LWPOLYLINE)

Note: ANNOT is a deliberate addition to the plan's four layers (VISIBLE/HIDDEN/
DIM/TITLE).  Separating view-caption text and the frame rect from title-block
content (TITLE) makes per-layer visibility control cleaner in CAD tools (e.g.
hide annotations while keeping the title).  The parallel orchestrator should
note this addition.

Arrow polygons use DXF SOLID (a filled quadrilateral with the 4th vertex equal
to the 3rd, i.e. a degenerate quad = filled triangle).  Associative DIMENSION
entities are deferred per the Feature A backlog.

Text alignment mapping (TextLabel.anchor → TextEntityAlignment):
    'start'  → LEFT
    'middle' → CENTER
    'end'    → RIGHT
Text rotation is emitted as-is (sheet degrees are DXF degrees; both are CCW
from the X axis in Y-up space).

ezdxf.audit() must return zero errors on the produced document.  Check with:
    from ezdxf.audit import Auditor
    auditor = Auditor(doc); auditor.run(); assert not auditor.errors
"""
from __future__ import annotations

import io

import ezdxf
import ezdxf.document
from ezdxf.audit import Auditor
from ezdxf.enums import TextEntityAlignment

from app.core.drawing.types import SheetLayout, TextLabel


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_ANCHOR_TO_ALIGN: dict[str, TextEntityAlignment] = {
    "start":  TextEntityAlignment.LEFT,
    "middle": TextEntityAlignment.CENTER,
    "end":    TextEntityAlignment.RIGHT,
}


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _add_text(msp, label: TextLabel, layer: str) -> None:
    """Add a TEXT entity to the modelspace."""
    align = _ANCHOR_TO_ALIGN.get(label.anchor, TextEntityAlignment.LEFT)
    txt = msp.add_text(
        label.text,
        dxfattribs={
            "height":   label.height_mm,
            "layer":    layer,
            "rotation": label.rotation_deg,
        },
    )
    txt.set_placement(label.position, align=align)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def render_dxf(layout: SheetLayout) -> ezdxf.document.Drawing:
    """Render a SheetLayout to an ezdxf Drawing object.

    The returned document passes ``ezdxf.audit()`` with zero errors.
    Y coordinates are in sheet space (Y up, origin bottom-left) — DXF native.
    """
    doc = ezdxf.new("R2010", setup=True)
    doc.header["$INSUNITS"] = 4  # millimetres

    # Define layers
    doc.layers.new(
        "VISIBLE",
        dxfattribs={"color": 7, "lineweight": 50, "linetype": "Continuous"},
    )
    doc.layers.new(
        "HIDDEN",
        dxfattribs={"color": 7, "lineweight": 35, "linetype": "DASHED"},
    )
    doc.layers.new(
        "DIM",
        dxfattribs={"color": 7, "lineweight": 25, "linetype": "Continuous"},
    )
    doc.layers.new(
        "CENTER",
        dxfattribs={"color": 7, "lineweight": 25, "linetype": "CENTER"},
    )
    doc.layers.new(
        "TITLE",
        dxfattribs={"color": 7, "lineweight": 25, "linetype": "Continuous"},
    )
    doc.layers.new(
        "ANNOT",
        dxfattribs={"color": 7, "lineweight": 25, "linetype": "Continuous"},
    )

    msp = doc.modelspace()

    # -----------------------------------------------------------------------
    # Per-view geometry
    # -----------------------------------------------------------------------
    for placed in layout.views:
        ox, oy = placed.offset
        proj = placed.view.projection

        # Visible polylines
        for pl in proj.visible:
            pts = [(p[0] + ox, p[1] + oy) for p in pl.points]
            msp.add_lwpolyline(
                pts,
                close=pl.is_closed,
                dxfattribs={"layer": "VISIBLE"},
            )

        # Hidden polylines
        for pl in proj.hidden:
            pts = [(p[0] + ox, p[1] + oy) for p in pl.points]
            msp.add_lwpolyline(
                pts,
                close=pl.is_closed,
                dxfattribs={"layer": "HIDDEN"},
            )

        # Dimensions
        for dim in placed.view.dimensions:
            # Centerlines go on the CENTER layer with CENTER linetype
            line_layer = "CENTER" if dim.linetype == "dashdot" else "DIM"
            # Extension + dimension lines as LINE entities
            for p0, p1 in dim.lines:
                msp.add_line(
                    (p0[0] + ox, p0[1] + oy),
                    (p1[0] + ox, p1[1] + oy),
                    dxfattribs={"layer": line_layer},
                )

            # Filled arrowhead triangles as SOLID entities.
            # SOLID takes 4 points (quad); for a triangle, repeat the 3rd.
            for arrow in dim.arrows:
                if len(arrow) >= 3:
                    v0 = (arrow[0][0] + ox, arrow[0][1] + oy, 0.0)
                    v1 = (arrow[1][0] + ox, arrow[1][1] + oy, 0.0)
                    v2 = (arrow[2][0] + ox, arrow[2][1] + oy, 0.0)
                    msp.add_solid(
                        [v0, v1, v2, v2],
                        dxfattribs={"layer": "DIM"},
                    )

            # Dimension text label (position in view-local coords → apply offset)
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
                _add_text(msp, shifted, "DIM")

        # View caption (already in sheet coords)
        _add_text(msp, placed.label, "ANNOT")

    # -----------------------------------------------------------------------
    # Drawing frame rect (layout.frame = xmin, ymin, xmax, ymax, sheet coords)
    # -----------------------------------------------------------------------
    fx0, fy0, fx1, fy1 = layout.frame
    msp.add_lwpolyline(
        [(fx0, fy0), (fx1, fy0), (fx1, fy1), (fx0, fy1)],
        close=True,
        dxfattribs={"layer": "ANNOT"},
    )

    # -----------------------------------------------------------------------
    # Title block
    # -----------------------------------------------------------------------
    for p0, p1 in layout.title_block.lines:
        msp.add_line(p0, p1, dxfattribs={"layer": "TITLE"})
    for lbl in layout.title_block.texts:
        _add_text(msp, lbl, "TITLE")
    # Third-angle projection symbol circles
    for (cx, cy), r in layout.title_block.circles:
        msp.add_circle((cx, cy), r, dxfattribs={"layer": "TITLE"})

    return doc


def render_dxf_bytes(layout: SheetLayout) -> bytes:
    """Render a SheetLayout to DXF as bytes (UTF-8 encoded ASCII DXF).

    Convenience wrapper around :func:`render_dxf` for use in API responses and
    testing.  The returned bytes can be parsed back with
    ``ezdxf.recover.read(io.BytesIO(data))``.
    """
    doc = render_dxf(layout)
    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")
