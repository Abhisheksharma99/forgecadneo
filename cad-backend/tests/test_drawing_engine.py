"""tests/test_drawing_engine.py — P1.8 engine-level golden tests.

All tests write real OCC geometry to temp STEP/STL files and exercise the
full generate_drawing() pipeline end-to-end.

Run:
    conda run -n forgecad python -m pytest tests/test_drawing_engine.py -v
"""

from __future__ import annotations

import os
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest

from app.core.drawing.engine import (
    DrawingGeometryError,
    DrawingRequest,
    DrawingResult,
    DrawingTimeoutError,
    generate_drawing,
)
from app.core.drawing.types import SheetSize, ViewName


# ---------------------------------------------------------------------------
# OCC geometry builders (imports deferred inside functions to avoid top-level
# import errors in environments without OCC on sys.path)
# ---------------------------------------------------------------------------

def _make_box_with_hole():
    """100 × 50 × 20 box with Ø16 through-hole along the Y-axis.

    Hole centre: X=50, Z=10 (centre of the XZ face).
    Axis: (0, 1, 0) → projects as a true circle in the FRONT view.
    Expected: Ø16 callout in SVG; hidden circle at back face.
    """
    from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder
    from OCC.Core.gp import gp_Ax2, gp_Dir, gp_Pnt

    box = BRepPrimAPI_MakeBox(100.0, 50.0, 20.0).Shape()
    cyl_ax = gp_Ax2(gp_Pnt(50.0, 0.0, 10.0), gp_Dir(0.0, 1.0, 0.0))
    cyl = BRepPrimAPI_MakeCylinder(cyl_ax, 8.0, 50.0).Shape()
    return BRepAlgoAPI_Cut(box, cyl).Shape()


def _make_box_for_stl():
    """60 × 40 × 30 simple box — used as the 'bracket' for the STL test."""
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox
    return BRepPrimAPI_MakeBox(60.0, 40.0, 30.0).Shape()


def _make_large_box():
    """500 × 100 × 50 box — too wide for A4 at 1:2; forces 1:5 scale."""
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeBox
    return BRepPrimAPI_MakeBox(500.0, 100.0, 50.0).Shape()


# ---------------------------------------------------------------------------
# File-writing helpers
# ---------------------------------------------------------------------------

def _write_step(shape, path: str) -> None:
    from OCC.Core.IFSelect import IFSelect_RetDone
    from OCC.Core.STEPControl import STEPControl_AsIs, STEPControl_Writer

    writer = STEPControl_Writer()
    writer.Transfer(shape, STEPControl_AsIs)
    status = writer.Write(path)
    assert status == IFSelect_RetDone, f"STEP write failed with status {status}"


def _write_stl(shape, path: str) -> None:
    from OCC.Core.BRepMesh import BRepMesh_IncrementalMesh
    from OCC.Core.StlAPI import StlAPI_Writer

    BRepMesh_IncrementalMesh(shape, 0.2).Perform()
    StlAPI_Writer().Write(shape, path)


# ---------------------------------------------------------------------------
# Module-scoped fixtures — files written once, reused across tests
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def box_hole_step(tmp_path_factory):
    """Temp STEP file: 100×50×20 box with Ø16 hole."""
    p = tmp_path_factory.mktemp("step") / "box_hole.step"
    _write_step(_make_box_with_hole(), str(p))
    return str(p)


@pytest.fixture(scope="module")
def bracket_stl(tmp_path_factory):
    """Temp STL file: simple box used as a 'bracket' for the mesh test."""
    p = tmp_path_factory.mktemp("stl") / "bracket.stl"
    _write_stl(_make_box_for_stl(), str(p))
    return str(p)


@pytest.fixture(scope="module")
def large_box_step(tmp_path_factory):
    """Temp STEP file: 500×100×50 box — expected scale 1:5 on A4."""
    p = tmp_path_factory.mktemp("step") / "large_box.step"
    _write_step(_make_large_box(), str(p))
    return str(p)


# ---------------------------------------------------------------------------
# Golden tests
# ---------------------------------------------------------------------------

def test_step_box_hole_svg_content(box_hole_step):
    """STEP box-with-hole: svg has Ø16, 100, all 5 layer group ids; scale 1:1."""
    req = DrawingRequest(
        source_path=box_hole_step,
        part_name="BoxHole",
    )
    result = generate_drawing(req)

    assert result.svg is not None, "Expected SVG output"
    assert result.dxf_bytes is None, "Expected no DXF for format='svg'"
    assert result.scale_label == "1:1", f"Expected 1:1, got {result.scale_label}"
    assert result.source_kind == "brep"

    svg = result.svg

    # All five mandatory SVG layer group ids (P1.7 contract)
    for gid in ("visible", "hidden", "dimensions", "annotations", "titleblock"):
        assert f'id="{gid}"' in svg, f"Missing SVG group id='{gid}'"

    # Ø16 diameter callout (hole radius=8, diameter=16)
    assert "Ø16" in svg, f"Missing Ø16 diameter callout in SVG"

    # Width dimension label '100' (model-true, value_scale=1.0 at 1:1)
    assert "100" in svg, "Missing '100' dimension in SVG"


def test_stl_bracket_mesh_warning(bracket_stl):
    """STL bracket: succeeds and carries the mesh-source advisory warning."""
    req = DrawingRequest(
        source_path=bracket_stl,
        part_name="Bracket",
    )
    result = generate_drawing(req)

    assert result.source_kind == "mesh"
    assert any("mesh-sourced" in w for w in result.warnings), (
        f"Expected 'mesh-sourced' warning, got: {result.warnings}"
    )


def test_format_dxf_only(box_hole_step):
    """format='dxf' → dxf_bytes non-empty, svg is None."""
    req = DrawingRequest(source_path=box_hole_step, format="dxf")
    result = generate_drawing(req)
    assert result.svg is None, "svg should be None for format='dxf'"
    assert result.dxf_bytes is not None
    assert len(result.dxf_bytes) > 0, "dxf_bytes should be non-empty"


def test_format_both(box_hole_step):
    """format='both' → svg and dxf_bytes both present and non-empty."""
    req = DrawingRequest(source_path=box_hole_step, format="both")
    result = generate_drawing(req)
    assert result.svg is not None, "svg missing for format='both'"
    assert result.dxf_bytes is not None, "dxf_bytes missing for format='both'"
    assert len(result.dxf_bytes) > 0


def test_include_hidden_false_empty_hidden_group(box_hole_step):
    """include_hidden=False → the SVG hidden group has no child elements."""
    req = DrawingRequest(source_path=box_hole_step, include_hidden=False)
    result = generate_drawing(req)
    assert result.svg is not None

    # Parse SVG with ElementTree; handle the SVG default namespace.
    root = ET.fromstring(result.svg)
    hidden_group = None
    for elem in root.iter():
        if elem.get("id") == "hidden":
            hidden_group = elem
            break

    assert hidden_group is not None, "No element with id='hidden' found in SVG"
    children = list(hidden_group)
    assert len(children) == 0, (
        f"Hidden group should be empty when include_hidden=False, "
        f"but found {len(children)} child elements"
    )


def test_absurd_tiny_budget_raises_timeout(tmp_path):
    """total_budget_s=0.000001 → DrawingTimeoutError before geometry is loaded."""
    # Use a real file path so the exception is purely budget-driven, not
    # file-not-found.  The budget of 1 µs expires before any I/O begins.
    p = tmp_path / "dummy.step"
    p.write_text("ISO-10303-21;")   # minimal (invalid) STEP-ish content

    req = DrawingRequest(
        source_path=str(p),
        total_budget_s=0.000001,   # 1 microsecond — expires before any work
    )
    with pytest.raises(DrawingTimeoutError):
        generate_drawing(req)


def test_garbage_step_file_raises_geometry_error(tmp_path):
    """A plain text file named .step → DrawingGeometryError with readable message."""
    p = tmp_path / "garbage.step"
    p.write_text("this is not a STEP file\n")

    req = DrawingRequest(source_path=str(p))
    with pytest.raises(DrawingGeometryError) as exc_info:
        generate_drawing(req)

    msg = str(exc_info.value)
    # Message must be human-readable (not just an exception class name)
    assert len(msg) > 10, f"Error message too short: '{msg}'"
    # Should mention the file path so the caller can diagnose
    assert "garbage.step" in msg or "STEP" in msg or "load" in msg.lower(), (
        f"Error message should reference the file or format: '{msg}'"
    )


def test_large_box_scale_and_dimension(large_box_step):
    """500mm-wide part on A4 → scale_label '1:5', SVG contains '500' and '1:5'."""
    req = DrawingRequest(
        source_path=large_box_step,
        part_name="LargeBox",
    )
    result = generate_drawing(req)

    assert result.scale_label == "1:5", (
        f"Expected 1:5 for 500mm part on A4, got {result.scale_label}"
    )
    assert result.svg is not None
    # Model-true width dimension '500' must appear in the SVG text
    assert "500" in result.svg, "Expected model-true '500' dimension in SVG"
    # Scale label appears in the title block
    assert "1:5" in result.svg, "Expected '1:5' scale label in SVG title block"
