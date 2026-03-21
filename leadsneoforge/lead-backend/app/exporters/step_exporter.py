"""
STEP AP214 exporter for manufacturing-grade CAD interchange.
Exports exact B-Rep topology (no mesh approximation).
"""
from pathlib import Path
from OCC.Core.STEPControl import STEPControl_Writer, STEPControl_AsIs
from OCC.Core.IFSelect import IFSelect_RetDone
from OCC.Core.TopoDS import TopoDS_Shape
from OCC.Core.Interface import Interface_Static


class STEPExporter:
    """
    STEP AP214 (automotive design) exporter.
    Produces files compatible with UG NX, SolidWorks, Fusion 360, Creo, CATIA.
    """

    def __init__(self, schema: str = "AP214"):
        """
        Initialize STEP exporter.

        Args:
            schema: STEP application protocol (AP214, AP203, AP242)
                   AP214 = automotive design (most compatible)
                   AP203 = configuration controlled 3D designs
                   AP242 = managed model-based 3D engineering (newest)
        """
        self.schema = schema
        self.writer = STEPControl_Writer()

        # Configure STEP settings for maximum compatibility
        self._configure_writer()

    def _configure_writer(self):
        """Configure STEP writer for manufacturing-grade output"""
        # Set schema (AP214 is most compatible)
        Interface_Static.SetCVal("write.step.schema", self.schema)

        # Set units to millimeters (ISO 10303 default)
        Interface_Static.SetCVal("write.step.unit", "MM")

        # Assembly mode (solid body)
        Interface_Static.SetIVal("write.step.assembly", 0)  # 0 = single solid

        # Precision (1e-6 mm = 0.001 micron tolerance)
        Interface_Static.SetRVal("write.precision.val", 1e-6)
        Interface_Static.SetRVal("write.precision.mode", 1)  # 1 = average

        # Product information
        Interface_Static.SetCVal("write.step.product.name", "CAD_Part")
        Interface_Static.SetCVal("write.step.origin", "ForgeCadNeo Backend")

        # Surface curves (exact representation)
        Interface_Static.SetIVal("write.surfacecurve.mode", 0)  # 0 = write exact 3D curves

    def export(
        self,
        shape: TopoDS_Shape,
        output_path: str | Path,
        part_name: str = "Part"
    ) -> bool:
        """
        Export B-Rep shape to STEP file.

        Args:
            shape: TopoDS_Shape to export
            output_path: Output file path (.step or .stp)
            part_name: Part name for STEP metadata

        Returns:
            True if export succeeded

        Raises:
            ValueError: If shape is invalid or export fails
        """
        if shape.IsNull():
            raise ValueError("Cannot export null shape")

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Set part name
        Interface_Static.SetCVal("write.step.product.name", part_name)

        # Transfer shape to STEP writer
        # STEPControl_AsIs preserves exact geometry (no faceting)
        transfer_status = self.writer.Transfer(shape, STEPControl_AsIs)

        if transfer_status != IFSelect_RetDone:
            raise ValueError(f"STEP transfer failed with status: {transfer_status}")

        # Write to file
        write_status = self.writer.Write(str(output_path))

        if write_status != IFSelect_RetDone:
            raise ValueError(f"STEP write failed with status: {write_status}")

        if not output_path.exists():
            raise ValueError(f"STEP file was not created at {output_path}")

        # Validate file size
        if output_path.stat().st_size < 1024:
            # 1KB is suspiciously small for a valid STEP file with header
            # Check if it has any data bodies
            with open(output_path, 'r') as f:
                content = f.read()
                if "MANIFOLD_SOLID_BREP" not in content and "ADVANCED_BREP_SHAPE_REPRESENTATION" not in content:
                     raise ValueError(f"STEP file created but appears empty or invalid (<1KB): {output_path}")
        
        return True

    def export_assembly(
        self,
        shapes: list[tuple[TopoDS_Shape, str]],
        output_path: str | Path,
        assembly_name: str = "Assembly"
    ) -> bool:
        """
        Export multiple shapes as STEP assembly.

        Args:
            shapes: List of (shape, name) tuples
            output_path: Output file path
            assembly_name: Assembly name for STEP metadata

        Returns:
            True if export succeeded
        """
        if not shapes:
            raise ValueError("No shapes to export")

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        # Enable assembly mode
        Interface_Static.SetIVal("write.step.assembly", 1)

        # Transfer all shapes
        for shape, name in shapes:
            if shape.IsNull():
                raise ValueError(f"Cannot export null shape: {name}")

            Interface_Static.SetCVal("write.step.product.name", name)
            transfer_status = self.writer.Transfer(shape, STEPControl_AsIs)

            if transfer_status != IFSelect_RetDone:
                raise ValueError(f"STEP transfer failed for {name}")

        # Write to file
        write_status = self.writer.Write(str(output_path))

        if write_status != IFSelect_RetDone:
            raise ValueError(f"STEP assembly write failed")

        return True


def export_step(
    shape: TopoDS_Shape,
    output_path: str | Path,
    part_name: str = "Part",
    schema: str = "AP214"
) -> bool:
    """
    Convenience function for STEP export.

    Args:
        shape: TopoDS_Shape to export
        output_path: Output file path
        part_name: Part name
        schema: STEP schema (AP214, AP203, AP242)

    Returns:
        True if successful

    Example:
        >>> from app.geometry.features.revolve import build_revolve
        >>> from app.schemas.feature_schema import RevolveFeature
        >>> feature = RevolveFeature(...)
        >>> shape = build_revolve(feature)
        >>> export_step(shape, "/tmp/part.step", "shaft_001")
    """
    exporter = STEPExporter(schema=schema)
    return exporter.export(shape, output_path, part_name)
