"""Tests for renderer_svg.py and renderer_dxf.py (Feature A, P1.7).

Fixture
-------
A4 landscape sheet (297×210 mm), scale 0.5 / "1:2".
One PlacedView at offset (30, 40):
    - 2 visible polylines (one chosen so sheet-coord (0,0) and (10,200) appear)
    - 1 hidden polyline
    - 1 linear DimensionEntity: 2 lines + 1 arrow triangle + TextLabel("100")
    - 1 vertical-dim DimensionEntity: 0 lines, 0 arrows, rotated TextLabel("30")
    - view caption TextLabel("FRONT") at sheet coords (55, 35)
A small TitleBlock with 2 line segments and 2 text fields.

Coordinate conventions tested:
    Sheet (0,0)   → SVG (0.0, 210.0)   [Y-flip: 210 - 0]
    Sheet (10,200) → SVG (10.0, 10.0)  [Y-flip: 210 - 200]
"""
from __future__ import annotations

import io
import xml.etree.ElementTree as ET

import ezdxf
import ezdxf.recover as ezdxf_recover
import pytest
from ezdxf.audit import Auditor

from app.core.drawing.renderer_dxf import render_dxf, render_dxf_bytes
from app.core.drawing.renderer_svg import render_svg
from app.core.drawing.types import (
    DimensionedView,
    DimensionEntity,
    PlacedView,
    Polyline2D,
    SheetLayout,
    SheetSize,
    TextLabel,
    TitleBlock,
    ViewName,
    ViewProjection,
)

# ---------------------------------------------------------------------------
# SVG namespace helper
# ---------------------------------------------------------------------------
_NS = "http://www.w3.org/2000/svg"


def _tag(name: str) -> str:
    return f"{{{_NS}}}{name}"


# ---------------------------------------------------------------------------
# Shared fixture construction
# ---------------------------------------------------------------------------

def _make_layout() -> SheetLayout:
    """Build a minimal but structurally complete A4 SheetLayout for tests."""

    # ── ViewProjection ────────────────────────────────────────────────────
    # P1: chosen so that after offset (30, 40):
    #     pt[0] = (-30+30, -40+40) = (0, 0)   sheet  → SVG (0.0, 210.0)
    #     pt[1] = (-20+30, 160+40) = (10, 200) sheet  → SVG (10.0, 10.0)
    p1 = Polyline2D([(-30.0, -40.0), (-20.0, 160.0)])
    # P2: ordinary rectangle in first quadrant of view space
    p2 = Polyline2D([(0.0, 0.0), (50.0, 0.0), (50.0, 30.0), (0.0, 30.0), (0.0, 0.0)])
    # H1: vertical hidden line
    h1 = Polyline2D([(10.0, 0.0), (10.0, 30.0)])

    proj = ViewProjection(
        view=ViewName.FRONT,
        visible=[p1, p2],
        hidden=[h1],
        circles=[],
        bbox=(-30.0, -40.0, 50.0, 160.0),
        source_kind="brep",
    )

    # ── DimensionEntities (view-local coords) ─────────────────────────────
    # dim1: linear horizontal, text "100"
    dim1 = DimensionEntity(
        kind="linear-h",
        value_mm=100.0,
        lines=[
            ((0.0, 35.0), (50.0, 35.0)),   # dim line
            ((0.0, 30.0), (0.0, 35.0)),    # left extension line
            ((50.0, 30.0), (50.0, 35.0)),  # right extension line
        ],
        arrows=[
            [(0.0, 35.0), (3.0, 36.5), (3.0, 33.5)],  # left arrowhead (triangle)
        ],
        label=TextLabel(
            position=(25.0, 38.0),
            text="100",
            height_mm=3.5,
            rotation_deg=0.0,
            anchor="middle",
        ),
    )

    # dim2: rotated label only (vertical dimension text, reads bottom-up)
    dim2 = DimensionEntity(
        kind="linear-v",
        value_mm=30.0,
        lines=[],
        arrows=[],
        label=TextLabel(
            position=(55.0, 15.0),
            text="30",
            height_mm=3.5,
            rotation_deg=90.0,
            anchor="middle",
        ),
    )

    dim_view = DimensionedView(projection=proj, dimensions=[dim1, dim2])

    # ── PlacedView ────────────────────────────────────────────────────────
    caption = TextLabel(
        position=(55.0, 35.0),  # already in sheet coords
        text="FRONT",
        height_mm=3.5,
        rotation_deg=0.0,
        anchor="middle",
    )
    placed = PlacedView(view=dim_view, offset=(30.0, 40.0), label=caption)

    # ── TitleBlock ────────────────────────────────────────────────────────
    title_block = TitleBlock(
        lines=[
            ((10.0, 5.0), (287.0, 5.0)),   # bottom border
            ((10.0, 5.0), (10.0, 15.0)),   # left side
        ],
        texts=[
            TextLabel(position=(50.0, 8.0),  text="ForgeCadNeo", height_mm=3.5, anchor="start"),
            TextLabel(position=(200.0, 8.0), text="1:2",         height_mm=3.5, anchor="middle"),
        ],
    )

    return SheetLayout(
        sheet=SheetSize.A4,
        width=297.0,
        height=210.0,
        scale=0.5,
        scale_label="1:2",
        frame=(10.0, 10.0, 287.0, 200.0),
        views=[placed],
        title_block=title_block,
    )


# ---------------------------------------------------------------------------
# SVG tests
# ---------------------------------------------------------------------------

class TestSVGRenderer:
    """Structural and coordinate-correctness tests for render_svg()."""

    @pytest.fixture(scope="class")
    def svg_string(self) -> str:
        return render_svg(_make_layout())

    @pytest.fixture(scope="class")
    def svg_root(self, svg_string: str) -> ET.Element:
        return ET.fromstring(svg_string)

    def test_parses_as_xml(self, svg_string: str) -> None:
        """SVG must be well-formed XML."""
        root = ET.fromstring(svg_string)
        assert root is not None

    def test_svg_dimensions(self, svg_root: ET.Element) -> None:
        """width / height must reflect the sheet dimensions."""
        assert svg_root.get("width") == "297mm"
        assert svg_root.get("height") == "210mm"

    def test_viewbox(self, svg_root: ET.Element) -> None:
        """viewBox must match sheet mm."""
        assert svg_root.get("viewBox") == "0 0 297 210"

    def test_exactly_five_group_ids(self, svg_root: ET.Element) -> None:
        """Exactly the five mandatory top-level groups must be present."""
        expected = {"visible", "hidden", "dimensions", "annotations", "titleblock"}
        found = {
            child.get("id")
            for child in svg_root
            if child.tag == _tag("g") and child.get("id")
        }
        assert found == expected

    def test_group_class_names(self, svg_root: ET.Element) -> None:
        """Each group must carry the corresponding fcn-* class."""
        class_map = {
            "visible":     "fcn-visible",
            "hidden":      "fcn-hidden",
            "dimensions":  "fcn-dim",
            "annotations": "fcn-annot",
            "titleblock":  "fcn-title",
        }
        groups = {
            child.get("id"): child
            for child in svg_root
            if child.tag == _tag("g") and child.get("id")
        }
        for gid, expected_cls in class_map.items():
            assert gid in groups, f"Group '{gid}' not found"
            assert groups[gid].get("class") == expected_cls, (
                f"Group '{gid}' has wrong class"
            )

    def test_hidden_polylines_have_dasharray(self, svg_root: ET.Element) -> None:
        """All polylines inside the hidden group must carry stroke-dasharray."""
        hidden_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "hidden"
        )
        polylines = [
            child for child in hidden_g if child.tag == _tag("polyline")
        ]
        assert len(polylines) >= 1, "hidden group has no polylines"
        for pl in polylines:
            assert pl.get("stroke-dasharray") is not None, (
                "hidden polyline missing stroke-dasharray"
            )

    def test_dim_text_100_present(self, svg_root: ET.Element) -> None:
        """The text '100' must appear inside the dimensions group."""
        dim_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "dimensions"
        )
        texts = [child for child in dim_g if child.tag == _tag("text")]
        assert any(t.text == "100" for t in texts), (
            "Text '100' not found in dimensions group"
        )

    def test_y_flip_sheet_origin_to_svg(self, svg_root: ET.Element) -> None:
        """Sheet (0,0) must emit as SVG y=210 (= 210 - 0)."""
        visible_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "visible"
        )
        # P1 polyline maps to sheet (0,0) as its first point.
        # Find any polyline that starts with "0.0,210.0" or "0,210"
        found = False
        for pl in visible_g.iter(_tag("polyline")):
            raw = pl.get("points", "")
            pairs = raw.strip().split()
            if pairs:
                x_str, y_str = pairs[0].split(",")
                if abs(float(x_str) - 0.0) < 1e-6 and abs(float(y_str) - 210.0) < 1e-6:
                    found = True
                    break
        assert found, "No SVG polyline starts at (0, 210) — Y-flip for sheet (0,0) broken"

    def test_y_flip_interior_point(self, svg_root: ET.Element) -> None:
        """Sheet (10,200) must emit as SVG (10, 10) = (10, 210-200)."""
        visible_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "visible"
        )
        found = False
        for pl in visible_g.iter(_tag("polyline")):
            raw = pl.get("points", "")
            pairs = raw.strip().split()
            for pair in pairs:
                x_str, y_str = pair.split(",")
                if abs(float(x_str) - 10.0) < 1e-6 and abs(float(y_str) - 10.0) < 1e-6:
                    found = True
                    break
            if found:
                break
        assert found, "SVG (10, 10) not found — Y-flip for sheet (10, 200) broken"

    def test_rotated_label_has_transform(self, svg_root: ET.Element) -> None:
        """The rotated dimension label (rotation_deg=90) must carry a transform."""
        dim_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "dimensions"
        )
        rotated = [
            t for t in dim_g.iter(_tag("text"))
            if t.get("transform") is not None
        ]
        assert len(rotated) >= 1, "No rotated text found in dimensions group"

    def test_rotated_label_rotation_is_negative(self, svg_root: ET.Element) -> None:
        """SVG rotation for a +90° sheet label must be -90° (negated)."""
        dim_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "dimensions"
        )
        for t in dim_g.iter(_tag("text")):
            transform = t.get("transform", "")
            if "rotate" in transform and t.text == "30":
                # e.g. "rotate(-90 85 155)" — first number after "rotate("
                inner = transform.split("rotate(")[1].split(")")[0]
                angle = float(inner.split()[0])
                assert angle < 0, f"Expected negative SVG rotation, got {angle}"
                return
        pytest.fail("Rotated label '30' with transform not found in dimensions")

    def test_visible_polylines_stroke_width(self, svg_root: ET.Element) -> None:
        """Visible polylines must use stroke-width 0.5."""
        visible_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "visible"
        )
        for pl in visible_g.iter(_tag("polyline")):
            sw = pl.get("stroke-width")
            assert sw is not None
            assert abs(float(sw) - 0.5) < 1e-6, f"Expected 0.5, got {sw}"

    def test_annotations_contain_caption(self, svg_root: ET.Element) -> None:
        """The annotations group must contain the view caption 'FRONT'."""
        annot_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "annotations"
        )
        texts = [t for t in annot_g.iter(_tag("text"))]
        assert any(t.text == "FRONT" for t in texts)

    def test_titleblock_contains_text(self, svg_root: ET.Element) -> None:
        """The titleblock group must contain 'ForgeCadNeo' and '1:2'."""
        title_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "titleblock"
        )
        texts = [t.text for t in title_g.iter(_tag("text"))]
        assert "ForgeCadNeo" in texts
        assert "1:2" in texts

    def test_arrows_are_filled_polygons(self, svg_root: ET.Element) -> None:
        """Arrowheads must be <polygon> elements with fill='black'."""
        dim_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "dimensions"
        )
        polys = [e for e in dim_g.iter(_tag("polygon"))]
        assert len(polys) >= 1, "No arrow polygon in dimensions group"
        for p in polys:
            assert p.get("fill") == "black", "Arrow polygon fill must be black"

    def test_frame_rect_in_annotations(self, svg_root: ET.Element) -> None:
        """The drawing frame rect must appear in the annotations group."""
        annot_g = next(
            c for c in svg_root
            if c.tag == _tag("g") and c.get("id") == "annotations"
        )
        rects = [e for e in annot_g.iter(_tag("rect"))]
        assert len(rects) >= 1, "No frame rect found in annotations"


# ---------------------------------------------------------------------------
# DXF tests
# ---------------------------------------------------------------------------

class TestDXFRenderer:
    """Structural, layer, and round-trip tests for render_dxf / render_dxf_bytes."""

    @pytest.fixture(scope="class")
    def dxf_doc(self) -> ezdxf.document.Drawing:
        return render_dxf(_make_layout())

    @pytest.fixture(scope="class")
    def dxf_bytes(self) -> bytes:
        return render_dxf_bytes(_make_layout())

    # ── Audit ──────────────────────────────────────────────────────────────

    def test_audit_zero_errors(self, dxf_doc: ezdxf.document.Drawing) -> None:
        """ezdxf Auditor must report zero errors."""
        auditor = Auditor(dxf_doc)
        auditor.run()
        assert len(auditor.errors) == 0, (
            f"DXF audit found errors: {auditor.errors}"
        )

    # ── Layer definitions ─────────────────────────────────────────────────

    def test_layer_hidden_linetype_is_dashed(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """HIDDEN layer must use the DASHED linetype."""
        layer = dxf_doc.layers.get("HIDDEN")
        assert layer is not None, "HIDDEN layer not defined"
        assert layer.dxf.linetype.upper() == "DASHED"

    def test_all_required_layers_exist(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """All five required layers must be defined."""
        for name in ("VISIBLE", "HIDDEN", "DIM", "TITLE", "ANNOT"):
            assert dxf_doc.layers.get(name) is not None, f"Layer {name!r} missing"

    def test_insunits_is_mm(self, dxf_doc: ezdxf.document.Drawing) -> None:
        """$INSUNITS header must be 4 (millimetres)."""
        assert dxf_doc.header["$INSUNITS"] == 4

    # ── Entity counts ─────────────────────────────────────────────────────

    def _entities_on_layer(
        self, doc: ezdxf.document.Drawing, layer: str
    ) -> list:
        return [e for e in doc.modelspace() if e.dxf.layer == layer]

    def test_visible_layer_entity_count(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """VISIBLE layer: exactly 2 LWPOLYLINE entities (p1 and p2)."""
        entities = self._entities_on_layer(dxf_doc, "VISIBLE")
        assert len(entities) == 2, (
            f"Expected 2 VISIBLE entities, got {len(entities)}"
        )
        assert all(e.dxftype() == "LWPOLYLINE" for e in entities)

    def test_hidden_layer_entity_count(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """HIDDEN layer: exactly 1 LWPOLYLINE entity (h1)."""
        entities = self._entities_on_layer(dxf_doc, "HIDDEN")
        assert len(entities) == 1, (
            f"Expected 1 HIDDEN entity, got {len(entities)}"
        )
        assert entities[0].dxftype() == "LWPOLYLINE"

    def test_dim_layer_has_lines(self, dxf_doc: ezdxf.document.Drawing) -> None:
        """DIM layer must contain LINE entities from dim1's 3 line segments."""
        lines = [
            e for e in self._entities_on_layer(dxf_doc, "DIM")
            if e.dxftype() == "LINE"
        ]
        # dim1 has 3 lines; dim2 has 0 lines
        assert len(lines) == 3, f"Expected 3 DIM LINEs, got {len(lines)}"

    def test_dim_layer_has_solid_arrowhead(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """DIM layer must contain exactly 1 SOLID (arrow triangle from dim1)."""
        solids = [
            e for e in self._entities_on_layer(dxf_doc, "DIM")
            if e.dxftype() == "SOLID"
        ]
        assert len(solids) == 1, f"Expected 1 DIM SOLID, got {len(solids)}"

    def test_dim_layer_text_entities(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """DIM layer must contain 2 TEXT entities (labels '100' and '30')."""
        texts = [
            e for e in self._entities_on_layer(dxf_doc, "DIM")
            if e.dxftype() == "TEXT"
        ]
        assert len(texts) == 2, f"Expected 2 DIM TEXT entities, got {len(texts)}"
        text_vals = {t.dxf.text for t in texts}
        assert "100" in text_vals
        assert "30" in text_vals

    def test_annot_layer_has_caption_and_frame(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """ANNOT layer: 1 TEXT (caption) + 1 LWPOLYLINE (frame rect)."""
        entities = self._entities_on_layer(dxf_doc, "ANNOT")
        texts = [e for e in entities if e.dxftype() == "TEXT"]
        polys = [e for e in entities if e.dxftype() == "LWPOLYLINE"]
        assert len(texts) == 1 and texts[0].dxf.text == "FRONT"
        assert len(polys) == 1

    def test_title_layer_entity_count(
        self, dxf_doc: ezdxf.document.Drawing
    ) -> None:
        """TITLE layer: 2 LINE + 2 TEXT entities."""
        entities = self._entities_on_layer(dxf_doc, "TITLE")
        lines = [e for e in entities if e.dxftype() == "LINE"]
        texts = [e for e in entities if e.dxftype() == "TEXT"]
        assert len(lines) == 2, f"Expected 2 TITLE LINEs, got {len(lines)}"
        assert len(texts) == 2, f"Expected 2 TITLE TEXTs, got {len(texts)}"

    # ── Round-trip ────────────────────────────────────────────────────────

    def test_bytes_round_trip(self, dxf_bytes: bytes) -> None:
        """DXF bytes must survive a recover.read() round-trip."""
        doc2, _ = ezdxf_recover.read(io.BytesIO(dxf_bytes))
        assert doc2 is not None

    def test_bytes_round_trip_visible_entities(self, dxf_bytes: bytes) -> None:
        """VISIBLE entities survive the round-trip intact."""
        doc2, _ = ezdxf_recover.read(io.BytesIO(dxf_bytes))
        visible = [e for e in doc2.modelspace() if e.dxf.layer == "VISIBLE"]
        assert len(visible) == 2

    def test_bytes_round_trip_hidden_linetype(self, dxf_bytes: bytes) -> None:
        """After round-trip, HIDDEN layer linetype is still DASHED."""
        doc2, _ = ezdxf_recover.read(io.BytesIO(dxf_bytes))
        layer = doc2.layers.get("HIDDEN")
        assert layer is not None
        assert layer.dxf.linetype.upper() == "DASHED"

    def test_dxf_no_y_flip(self, dxf_doc: ezdxf.document.Drawing) -> None:
        """DXF emits sheet Y coords directly — hidden line H1 sheet Y=[40,70]."""
        # h1 is at view-local (10,0)-(10,30), offset (30,40):
        #   sheet (40,40) to (40,70)  — no flip
        hidden_entities = self._entities_on_layer(dxf_doc, "HIDDEN")
        assert len(hidden_entities) == 1
        lw = hidden_entities[0]
        # LWPOLYLINE gives (x, y[, z, start_width, end_width, bulge])
        pts = list(lw.get_points("xy"))
        ys = [p[1] for p in pts]
        assert all(40.0 <= y <= 70.0 for y in ys), (
            f"Y-flip should NOT occur in DXF; got ys={ys}"
        )
