"""
STL mesh exporter - VISUALIZATION ONLY.
CRITICAL: STL is NOT the source of truth. Use only for preview/rendering.
"""
from pathlib import Path
from OCC.Core.StlAPI import StlAPI_Writer
from OCC.Core.BRepMesh import BRepMesh_IncrementalMesh
from OCC.Core.TopoDS import TopoDS_Shape


class STLExporter:
    """
    STL tessellation exporter.
    WARNING: Mesh is approximate. Use STEP/IGES for manufacturing.
    """

    @staticmethod
    def export(
        shape: TopoDS_Shape,
        output_path: str | Path,
        linear_deflection: float = 0.1,
        angular_deflection: float = 0.5
    ) -> bool:
        """
        Export shape as tessellated STL mesh.

        Args:
            shape: TopoDS_Shape to tessellate
            output_path: Output STL file path
            linear_deflection: Max distance between mesh and surface (mm)
            angular_deflection: Max angle between adjacent facets (radians)

        Returns:
            True if export succeeded

        Note:
            Smaller deflection = higher quality = larger file size.
            Typical values:
            - Preview quality: 0.5mm linear, 0.5 rad angular
            - Good quality: 0.1mm linear, 0.1 rad angular
            - High quality: 0.01mm linear, 0.05 rad angular
        """
        if shape.IsNull():
            raise ValueError("Cannot export null shape")

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Tessellate shape (create mesh approximation)
        mesh = BRepMesh_IncrementalMesh(shape, linear_deflection, False, angular_deflection, True)
        mesh.Perform()

        if not mesh.IsDone():
            raise ValueError("Mesh tessellation failed")

        # Write STL file
        stl_writer = StlAPI_Writer()
        stl_writer.Write(shape, str(output_path))

        if not output_path.exists():
            raise ValueError(f"STL file was not created at {output_path}")

        return True


def export_stl(
    shape: TopoDS_Shape,
    output_path: str | Path,
    quality: float = 0.1
) -> bool:
    """
    Convenience function for STL export with quality parameter.

    Args:
        shape: TopoDS_Shape to export
        output_path: Output file path
        quality: Quality factor (0.001 = high, 1.0 = low)

    Returns:
        True if successful

    Example:
        >>> # Low quality for fast preview
        >>> export_stl(shape, "preview.stl", quality=0.5)
        >>>
        >>> # High quality for rendering
        >>> export_stl(shape, "render.stl", quality=0.01)
    """
    # Map quality to deflection parameters
    linear_deflection = quality
    angular_deflection = quality * 5  # Scale angular with linear

    exporter = STLExporter()
    return exporter.export(shape, output_path, linear_deflection, angular_deflection)
