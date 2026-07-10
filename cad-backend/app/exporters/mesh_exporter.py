"""
Mesh-derived export formats (3MF and DXF) from a frontend-compiled STL mesh.

The frontend compiles OpenSCAD → STL in the browser (WASM) and uploads it,
exactly like the STL→STEP path. We reuse that reliable STL artifact to produce:

- 3MF  : the modern 3D-printing container (color/units/metadata aware), via trimesh.
- DXF  : a 2D top-view outline of the part for laser/waterjet/CNC-router cutting,
         via trimesh's planar projection of the mesh silhouette.

Both deps (trimesh, ezdxf) are pure-Python and ship in requirements.txt.
"""
from pathlib import Path
import tempfile
import uuid


def _out_path(suffix: str) -> Path:
    out_dir = Path(tempfile.gettempdir()) / "forgecad_exports"
    out_dir.mkdir(exist_ok=True)
    return out_dir / f"{uuid.uuid4().hex}{suffix}"


def convert_stl_to_3mf(stl_path: str, part_name: str = "model") -> str:
    """Convert an STL mesh to a 3MF file. Returns the output path."""
    import trimesh

    mesh = trimesh.load(stl_path, file_type="stl")
    if mesh.is_empty or len(mesh.faces) == 0:
        raise ValueError("STL mesh is empty; cannot export 3MF")
    mesh.metadata["name"] = part_name

    out_path = _out_path(".3mf")
    mesh.export(str(out_path), file_type="3mf")
    if not out_path.exists() or out_path.stat().st_size < 64:
        raise ValueError("3MF file was not created or is empty")
    return str(out_path)


def convert_stl_to_dxf(stl_path: str, part_name: str = "model") -> str:
    """Project an STL mesh onto the XY plane (top view) and write the outline as DXF.

    Returns the output path. Raises ValueError if the projection yields no outline.
    """
    import trimesh

    mesh = trimesh.load(stl_path, file_type="stl")
    if mesh.is_empty or len(mesh.faces) == 0:
        raise ValueError("STL mesh is empty; cannot export DXF")

    # Planar silhouette of the part looking down +Z (the natural cut-layout view).
    outline = mesh.projected(normal=[0, 0, 1])
    if outline is None or len(getattr(outline, "entities", [])) == 0:
        raise ValueError("Could not derive a 2D outline from the mesh")

    out_path = _out_path(".dxf")
    outline.export(str(out_path), file_type="dxf")
    if not out_path.exists() or out_path.stat().st_size < 64:
        raise ValueError("DXF file was not created or is empty")
    return str(out_path)
