"""
Parametric Editor - STEP 5 in the correct pipeline

This provides CAD-like parametric editing operations:
- Chamfers
- Fillets
- Tapers
- Boolean operations (cut, union, fuse)

This is where pythonOCC shines - maintaining topology during edits.

CRITICAL: This is 100% deterministic. NO AI.
"""
from typing import List, Optional, Tuple
from pathlib import Path

try:
    from OCC.Core.TopoDS import TopoDS_Shape
    from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeFillet, BRepFilletAPI_MakeChamfer
    from OCC.Core.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse, BRepAlgoAPI_Common
    from OCC.Core.TopExp import TopExp_Explorer
    from OCC.Core.TopAbs import TopAbs_EDGE, TopAbs_FACE
    from OCC.Core.TopoDS import topods_Edge, topods_Face
    from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakeBox
    from OCC.Core.gp import gp_Pnt, gp_Ax2, gp_Dir, gp_Vec, gp_Trsf
    from OCC.Core.BRepBuilderAPI import BRepBuilderAPI_Transform
    from OCC.Extend.DataExchange import read_step_file, write_step_file
    HAS_OCCT = True
except ImportError:
    HAS_OCCT = False
    print("⚠️ WARNING: pythonOCC not installed - parametric editing will fail")


class ParametricEditor:
    """
    Parametric CAD editor using pythonOCC.

    Provides SolidWorks-like editing operations.
    """

    def __init__(self):
        if not HAS_OCCT:
            raise RuntimeError(
                "pythonOCC not installed. Install with: "
                "conda install -c conda-forge pythonocc-core"
            )

    def load_step(self, step_file_path: str) -> TopoDS_Shape:
        """
        Load a STEP file.

        Args:
            step_file_path: Path to STEP file

        Returns:
            TopoDS_Shape
        """
        shape = read_step_file(step_file_path)
        if shape is None:
            raise RuntimeError(f"Failed to load STEP file: {step_file_path}")
        return shape

    def add_fillet(
        self,
        shape: TopoDS_Shape,
        radius: float,
        edge_indices: Optional[List[int]] = None
    ) -> TopoDS_Shape:
        """
        Add fillet (rounded edge) to shape.

        Args:
            shape: Input shape
            radius: Fillet radius in mm
            edge_indices: List of edge indices to fillet (None = all edges)

        Returns:
            Modified shape
        """
        fillet_maker = BRepFilletAPI_MakeFillet(shape)

        # Get edges
        edges = []
        explorer = TopExp_Explorer(shape, TopAbs_EDGE)
        while explorer.More():
            edge = topods_Edge(explorer.Current())
            edges.append(edge)
            explorer.Next()

        if not edges:
            raise ValueError("No edges found in shape")

        # Apply fillet to specified edges (or all if not specified)
        if edge_indices is None:
            edge_indices = list(range(len(edges)))

        for idx in edge_indices:
            if idx < len(edges):
                fillet_maker.Add(radius, edges[idx])

        try:
            result = fillet_maker.Shape()
            return result
        except Exception as e:
            raise RuntimeError(f"Fillet operation failed: {str(e)}")

    def add_chamfer(
        self,
        shape: TopoDS_Shape,
        distance: float,
        angle: float = 45.0,
        edge_indices: Optional[List[int]] = None
    ) -> TopoDS_Shape:
        """
        Add chamfer to edges.

        Args:
            shape: Input shape
            distance: Chamfer distance in mm
            angle: Chamfer angle in degrees (default 45°)
            edge_indices: List of edge indices to chamfer (None = all edges)

        Returns:
            Modified shape
        """
        chamfer_maker = BRepFilletAPI_MakeChamfer(shape)

        # Get edges
        edges = []
        explorer = TopExp_Explorer(shape, TopAbs_EDGE)
        while explorer.More():
            edge = topods_Edge(explorer.Current())
            edges.append(edge)
            explorer.Next()

        if not edges:
            raise ValueError("No edges found in shape")

        # Get faces for chamfer reference
        faces = []
        face_explorer = TopExp_Explorer(shape, TopAbs_FACE)
        while face_explorer.More():
            face = topods_Face(face_explorer.Current())
            faces.append(face)
            face_explorer.Next()

        # Apply chamfer to specified edges
        if edge_indices is None:
            edge_indices = list(range(len(edges)))

        for idx in edge_indices:
            if idx < len(edges) and len(faces) > 0:
                # Use first face as reference (simplified)
                chamfer_maker.Add(distance, edges[idx], faces[0])

        try:
            result = chamfer_maker.Shape()
            return result
        except Exception as e:
            raise RuntimeError(f"Chamfer operation failed: {str(e)}")

    def add_taper(
        self,
        shape: TopoDS_Shape,
        angle: float,
        axis_start: Tuple[float, float, float] = (0, 0, 0),
        axis_direction: Tuple[float, float, float] = (0, 0, 1),
        length: float = 100.0
    ) -> TopoDS_Shape:
        """
        Add conical taper to cylindrical shape.

        Note: This is a simplified implementation.
        Full taper requires more complex boolean operations.

        Args:
            shape: Input shape
            angle: Taper angle in degrees
            axis_start: Start point of taper axis
            axis_direction: Direction of taper
            length: Length of taper

        Returns:
            Modified shape
        """
        # This is a placeholder for taper operation
        # Full implementation would require creating a tapered cone
        # and using boolean operations
        print("⚠️ WARNING: Taper operation not fully implemented yet")
        return shape

    def boolean_cut(
        self,
        base_shape: TopoDS_Shape,
        tool_shape: TopoDS_Shape
    ) -> TopoDS_Shape:
        """
        Boolean cut operation (subtract tool from base).

        Args:
            base_shape: Base shape
            tool_shape: Tool shape to subtract

        Returns:
            Result shape
        """
        cut_op = BRepAlgoAPI_Cut(base_shape, tool_shape)
        if not cut_op.IsDone():
            raise RuntimeError("Boolean cut operation failed")
        return cut_op.Shape()

    def boolean_union(
        self,
        shape1: TopoDS_Shape,
        shape2: TopoDS_Shape
    ) -> TopoDS_Shape:
        """
        Boolean union operation (fuse shapes).

        Args:
            shape1: First shape
            shape2: Second shape

        Returns:
            Fused shape
        """
        fuse_op = BRepAlgoAPI_Fuse(shape1, shape2)
        if not fuse_op.IsDone():
            raise RuntimeError("Boolean union operation failed")
        return fuse_op.Shape()

    def create_hole(
        self,
        base_shape: TopoDS_Shape,
        center: Tuple[float, float, float],
        diameter: float,
        depth: float,
        through: bool = False
    ) -> TopoDS_Shape:
        """
        Create a hole in the shape.

        Args:
            base_shape: Base shape
            center: Hole center coordinates (x, y, z)
            diameter: Hole diameter
            depth: Hole depth (ignored if through=True)
            through: Whether hole is through-hole

        Returns:
            Shape with hole
        """
        radius = diameter / 2.0

        # Determine depth for through hole
        if through:
            # Use a large depth
            depth = 1000.0

        # Create cylindrical tool
        axis = gp_Ax2(gp_Pnt(*center), gp_Dir(0, 0, -1))
        cylinder = BRepPrimAPI_MakeCylinder(axis, radius, depth).Shape()

        # Cut hole from base
        return self.boolean_cut(base_shape, cylinder)

    def create_slot(
        self,
        base_shape: TopoDS_Shape,
        start: Tuple[float, float, float],
        end: Tuple[float, float, float],
        width: float,
        depth: float
    ) -> TopoDS_Shape:
        """
        Create a slot in the shape.

        Args:
            base_shape: Base shape
            start: Slot start coordinates
            end: Slot end coordinates
            width: Slot width
            depth: Slot depth

        Returns:
            Shape with slot
        """
        # Simplified slot implementation using a box
        # Full implementation would create rounded slot ends

        # Calculate slot dimensions
        import math
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        dz = end[2] - start[2]
        length = math.sqrt(dx*dx + dy*dy + dz*dz)

        # Create box for slot
        box = BRepPrimAPI_MakeBox(
            gp_Pnt(start[0] - width/2, start[1] - width/2, start[2]),
            length,
            width,
            depth
        ).Shape()

        # Rotate box to align with slot direction (simplified)
        # Full implementation would calculate proper rotation

        # Cut slot from base
        return self.boolean_cut(base_shape, box)

    def translate_shape(
        self,
        shape: TopoDS_Shape,
        vector: Tuple[float, float, float]
    ) -> TopoDS_Shape:
        """
        Translate shape by vector.

        Args:
            shape: Input shape
            vector: Translation vector (x, y, z)

        Returns:
            Translated shape
        """
        trsf = gp_Trsf()
        trsf.SetTranslation(gp_Vec(*vector))
        transform = BRepBuilderAPI_Transform(shape, trsf)
        return transform.Shape()

    def rotate_shape(
        self,
        shape: TopoDS_Shape,
        axis_start: Tuple[float, float, float],
        axis_direction: Tuple[float, float, float],
        angle_degrees: float
    ) -> TopoDS_Shape:
        """
        Rotate shape around axis.

        Args:
            shape: Input shape
            axis_start: Axis origin point
            axis_direction: Axis direction vector
            angle_degrees: Rotation angle in degrees

        Returns:
            Rotated shape
        """
        import math
        angle_rad = math.radians(angle_degrees)

        trsf = gp_Trsf()
        axis = gp_Ax1(gp_Pnt(*axis_start), gp_Dir(*axis_direction))
        trsf.SetRotation(axis, angle_rad)

        transform = BRepBuilderAPI_Transform(shape, trsf)
        return transform.Shape()
