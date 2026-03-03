"""
SCAD Program Builder - Converts Intent to OpenSCAD Code

This is Layer 2 from Fix_agents_and_3d_models.txt:
- Takes structured intent JSON
- Outputs pure OpenSCAD program
- 100% deterministic - same intent always produces same code

This is WHY NeoCad works - it generates executable geometry code,
not raw dimensions that require guessing.
"""

from typing import Dict, Any, List, Optional, Union
from .intent_model import (
    CADIntent,
    RectangleSketch,
    CircleSketch,
    PolygonSketch,
    CustomSketch,
    ExtrudeOperation,
    CutExtrudeOperation,
    CutHoleOperation,
    ThroughHoleOperation,
    RevolveOperation,
    FilletOperation,
    ChamferOperation,
    MirrorOperation,
    LinearPatternOperation,
    CircularPatternOperation,
    SketchPlane,
)


class SCADProgramBuilder:
    """
    Converts CADIntent to OpenSCAD code.

    Example:
        builder = SCADProgramBuilder()
        intent = CADIntent(
            base_sketch=RectangleSketch(type="rectangle", width=100, height=50),
            operations=[ExtrudeOperation(op="extrude", depth=20)]
        )
        code = builder.build(intent)
    """

    def __init__(self, resolution: int = 50):
        self.resolution = resolution

    def build(self, intent: CADIntent) -> str:
        """Build complete OpenSCAD program from intent."""
        lines = []

        # Header
        lines.append(f"// {intent.name}")
        if intent.description:
            lines.append(f"// {intent.description}")
        lines.append("")
        lines.append(f"$fn = {self.resolution};")
        lines.append("")

        # Get dimensions from sketch
        sketch = intent.base_sketch
        if hasattr(sketch, 'width'):
            lines.append(f"width = {sketch.width};")
        if hasattr(sketch, 'height'):
            lines.append(f"height = {sketch.height};")
        if hasattr(sketch, 'diameter'):
            lines.append(f"diameter = {sketch.diameter};")

        # Get depth from first extrude operation
        depth = 20  # default
        for op in intent.operations:
            if hasattr(op, 'depth') and op.depth:
                depth = op.depth
                break
        lines.append(f"depth = {depth};")
        lines.append("")

        # Build geometry
        geometry = self._build_geometry(intent, depth)
        lines.append(geometry)

        return "\n".join(lines)

    def _build_geometry(self, intent: CADIntent, depth: float) -> str:
        """Build the main geometry."""
        sketch = intent.base_sketch

        # Collect holes
        holes = []
        for op in intent.operations:
            if isinstance(op, (CutHoleOperation, ThroughHoleOperation)):
                holes.append(op)

        # Build the shape
        if isinstance(sketch, RectangleSketch):
            base_shape = f"linear_extrude(height=depth)\n    square([width, height], center=false);"
        elif isinstance(sketch, CircleSketch):
            base_shape = f"cylinder(h=depth, d=diameter);"
        elif isinstance(sketch, PolygonSketch):
            points_str = ", ".join([f"[{p.x}, {p.y}]" for p in sketch.points])
            base_shape = f"linear_extrude(height=depth)\n    polygon(points=[{points_str}]);"
        else:
            base_shape = f"cube([100, 50, depth]);"

        # If no holes, just return base shape
        if not holes:
            return base_shape

        # With holes, use difference()
        lines = ["difference() {"]
        lines.append(f"    // Base shape")
        # Indent base shape
        for line in base_shape.split('\n'):
            lines.append(f"    {line}")
        lines.append("")

        # Add holes
        for i, hole in enumerate(holes):
            if isinstance(hole, (CutHoleOperation, ThroughHoleOperation)):
                pos_x = hole.position.x if hasattr(hole, 'position') else 0
                pos_y = hole.position.y if hasattr(hole, 'position') else 0
                hole_d = hole.diameter

                lines.append(f"    // Hole {i+1}")
                lines.append(f"    translate([{pos_x}, {pos_y}, -1])")
                lines.append(f"        cylinder(h=depth+2, d={hole_d});")

        lines.append("}")

        return "\n".join(lines)


def build_scad_from_intent(intent: CADIntent, resolution: int = 50) -> str:
    """
    Convenience function to build OpenSCAD code from intent.

    Args:
        intent: CADIntent object or dict
        resolution: $fn value for curves

    Returns:
        OpenSCAD code as string
    """
    if isinstance(intent, dict):
        from .intent_model import intent_from_dict
        intent = intent_from_dict(intent)

    builder = SCADProgramBuilder(resolution=resolution)
    return builder.build(intent)


def build_scad_from_dimensions(
    width: float,
    height: float,
    depth: float,
    holes: List[Dict] = None,
    name: str = "part"
) -> str:
    """
    Build simple extruded block with holes.

    Args:
        width: Block width (X)
        height: Block height (Y)
        depth: Block depth (Z)
        holes: List of {"diameter": d, "x": x, "y": y}
        name: Part name

    Returns:
        OpenSCAD code
    """
    from .intent_model import create_simple_block_intent

    intent = create_simple_block_intent(width, height, depth, holes or [])
    intent.name = name

    return build_scad_from_intent(intent)
