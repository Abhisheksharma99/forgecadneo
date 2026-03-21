"""
IGES exporter for legacy CAD system compatibility.
Exports exact B-Rep topology with IGES 5.3 standard.
"""
from pathlib import Path
from OCC.Core.IGESControl import IGESControl_Writer, IGESControl_Controller
from OCC.Core.IFSelect import IFSelect_RetDone
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.Interface import Interface_Static


class IGESExporter:
    """
    IGES 5.3 exporter for legacy CAD compatibility.
    While STEP is preferred, IGES remains important for older systems.
    """

    def __init__(self, brep_mode: bool = True):
        """
        Initialize IGES exporter.

        Args:
            brep_mode: True = export as B-Rep solids (exact)
                      False = export as surfaces (less accurate)
        """
        # Initialize IGES system
        IGESControl_Controller.Init()

        self.writer = IGESControl_Writer()
        self.brep_mode = brep_mode

        # Configure writer
        self._configure_writer()

    def _configure_writer(self):
        """Configure IGES writer for maximum compatibility"""
        # Set units to millimeters
        Interface_Static.SetCVal("write.iges.unit", "MM")

        # IGES version 5.3 (most compatible)
        Interface_Static.SetIVal("write.iges.version", 11)  # 11 = IGES 5.3

        # B-Rep mode (solid vs surface)
        if self.brep_mode:
            # Write as B-Rep solids (IGES entity 186 - Manifold Solid B-Rep Object)
            Interface_Static.SetIVal("write.iges.brep.mode", 1)
        else:
            # Write as surfaces (IGES entity 144 - Trimmed Surface)
            Interface_Static.SetIVal("write.iges.brep.mode", 0)

        # Precision
        Interface_Static.SetRVal("write.precision.val", 1e-6)

        # Header information
        Interface_Static.SetCVal("write.iges.header.author", "ForgeCadNeo")
        Interface_Static.SetCVal("write.iges.header.company", "ForgeCadNeo Backend")

    def export(
        self,
        shape: TopoDS_Shape,
        output_path: str | Path,
        part_name: str = "Part"
    ) -> bool:
        """
        Export B-Rep shape to IGES file.

        Args:
            shape: TopoDS_Shape to export
            output_path: Output file path (.iges or .igs)
            part_name: Part name for IGES metadata

        Returns:
            True if export succeeded

        Raises:
            ValueError: If shape is invalid or export fails
        """
        if shape.IsNull():
            raise ValueError("Cannot export null shape")

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Transfer shape to IGES writer
        self.writer.AddShape(shape)

        # Compute model (prepare for writing)
        self.writer.ComputeModel()

        # Write to file
        write_status = self.writer.Write(str(output_path))

        if write_status != IFSelect_RetDone:
            raise ValueError(f"IGES write failed with status: {write_status}")

        if not output_path.exists():
            raise ValueError(f"IGES file was not created at {output_path}")

        return True

    def export_multiple(
        self,
        shapes: list[TopoDS_Shape],
        output_path: str | Path
    ) -> bool:
        """
        Export multiple shapes to single IGES file.

        Args:
            shapes: List of TopoDS_Shape objects
            output_path: Output file path

        Returns:
            True if export succeeded
        """
        if not shapes:
            raise ValueError("No shapes to export")

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Add all shapes
        for shape in shapes:
            if shape.IsNull():
                raise ValueError("Cannot export null shape in collection")
            self.writer.AddShape(shape)

        # Compute and write
        self.writer.ComputeModel()
        write_status = self.writer.Write(str(output_path))

        if write_status != IFSelect_RetDone:
            raise ValueError("IGES write failed for multiple shapes")

        return True


def export_iges(
    shape: TopoDS_Shape,
    output_path: str | Path,
    part_name: str = "Part",
    brep_mode: bool = True
) -> bool:
    """
    Convenience function for IGES export.

    Args:
        shape: TopoDS_Shape to export
        output_path: Output file path
        part_name: Part name (metadata only)
        brep_mode: True = B-Rep solids, False = surfaces

    Returns:
        True if successful

    Example:
        >>> from app.geometry.features.revolve import build_revolve
        >>> shape = build_revolve(feature)
        >>> export_iges(shape, "/tmp/part.iges", "shaft_001")
    """
    exporter = IGESExporter(brep_mode=brep_mode)
    return exporter.export(shape, output_path, part_name)
