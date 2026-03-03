"""
Fillet and chamfer operations using OCCT BRepFilletAPI.
Applies exact edge blending to B-Rep solids.
"""
from typing import Optional, List
from OCC.Core.BRepFilletAPI import BRepFilletAPI_MakeFillet, BRepFilletAPI_MakeChamfer
from OCC.Core.TopoDS import TopoDS_Shape, TopoDS_Edge, topods
from OCC.Core.TopExp import TopExp_Explorer
from OCC.Core.TopAbs import TopAbs_EDGE
from OCC.Core.TopTools import TopTools_IndexedMapOfShape
from OCC.Core.TopExp import topexp
import math

from app.schemas.feature_schema import FilletFeature, ChamferFeature
from app.geometry.primitives.base import validate_shape


class FilletChamferOperations:
    """
    Exact edge blending operations.
    Maintains B-Rep topology with analytical blend surfaces where possible.
    """

    @staticmethod
    def apply_fillet(
        shape: TopoDS_Shape,
        feature: FilletFeature
    ) -> TopoDS_Shape:
        """
        Apply constant-radius fillet to edges.

        Args:
            shape: Solid to fillet
            feature: FilletFeature with radius and edge selection

        Returns:
            TopoDS_Shape (filleted solid)

        Raises:
            ValueError: If fillet operation fails
        """
        if feature.suppressed:
            raise ValueError("Cannot apply suppressed feature")

        if feature.radius <= 0:
            raise ValueError("Fillet radius must be positive")

        # Create fillet builder
        fillet_builder = BRepFilletAPI_MakeFillet(shape)

        # Get edges to fillet
        edges = FilletChamferOperations._get_edges(shape, feature.edge_indices)

        if not edges:
            raise ValueError("No edges found to fillet")

        # Add fillet to each edge
        edges_added = 0
        failed_edges = []

        for edge in edges:
            try:
                fillet_builder.Add(feature.radius, edge)
                edges_added += 1
            except Exception as e:
                failed_edges.append(str(e))
                continue

        if edges_added == 0:
            raise ValueError(f"Failed to add fillet to any edges: {'; '.join(failed_edges)}")

        # Build filleted shape
        try:
            fillet_builder.Build()

            if not fillet_builder.IsDone():
                raise ValueError("Fillet operation failed - radius may be too large for edge geometry")

            result = fillet_builder.Shape()

        except Exception as e:
            raise ValueError(f"Fillet build failed: {str(e)}")

        # Validate result
        is_valid, errors = validate_shape(result)
        if not is_valid:
            raise ValueError(f"Invalid shape after fillet: {', '.join(errors)}")

        return result

    @staticmethod
    def apply_chamfer(
        shape: TopoDS_Shape,
        feature: ChamferFeature
    ) -> TopoDS_Shape:
        """
        Apply chamfer to edges.

        Args:
            shape: Solid to chamfer
            feature: ChamferFeature with distance/angle and edge selection

        Returns:
            TopoDS_Shape (chamfered solid)

        Raises:
            ValueError: If chamfer operation fails
        """
        if feature.suppressed:
            raise ValueError("Cannot apply suppressed feature")

        if feature.distance <= 0:
            raise ValueError("Chamfer distance must be positive")

        # Create chamfer builder
        chamfer_builder = BRepFilletAPI_MakeChamfer(shape)

        # Get edges to chamfer
        edges = FilletChamferOperations._get_edges(shape, feature.edge_indices)

        if not edges:
            raise ValueError("No edges found to chamfer")

        # Calculate chamfer distances based on angle
        # For symmetric chamfer: d1 = d2 = distance
        # For angled chamfer: d2 = d1 * tan(angle)
        d1 = feature.distance
        angle_rad = math.radians(feature.angle)
        d2 = d1 * math.tan(angle_rad)

        # Add chamfer to each edge
        edges_added = 0
        for edge in edges:
            try:
                # Symmetric chamfer if angle is 45°, otherwise asymmetric
                if abs(feature.angle - 45.0) < 0.1:
                    chamfer_builder.Add(d1, edge)
                else:
                    chamfer_builder.Add(d1, d2, edge)
                edges_added += 1
            except Exception as e:
                continue

        if edges_added == 0:
            raise ValueError("Failed to add chamfer to any edges")

        # Build chamfered shape
        try:
            chamfer_builder.Build()

            if not chamfer_builder.IsDone():
                raise ValueError("Chamfer operation failed")

            result = chamfer_builder.Shape()

        except Exception as e:
            raise ValueError(f"Chamfer build failed: {str(e)}")

        # Validate result
        is_valid, errors = validate_shape(result)
        if not is_valid:
            raise ValueError(f"Invalid shape after chamfer: {', '.join(errors)}")

        return result

    @staticmethod
    def _get_edges(
        shape: TopoDS_Shape,
        edge_indices: Optional[List[int]] = None
    ) -> List[TopoDS_Edge]:
        """
        Extract edges from shape for fillet/chamfer operations.

        Args:
            shape: TopoDS_Shape to extract edges from
            edge_indices: Optional list of edge indices (None = all edges)

        Returns:
            List of TopoDS_Edge
        """
        edge_map = TopTools_IndexedMapOfShape()
        topexp.MapShapes(shape, TopAbs_EDGE, edge_map)

        edges = []
        num_edges = edge_map.Size() if hasattr(edge_map, 'Size') else edge_map.Extent()

        if edge_indices is None:
            # Return all edges
            for i in range(1, num_edges + 1):
                edge = edge_map.FindKey(i)
                edges.append(topods.Edge(edge))
        else:
            # Return specified edges (1-indexed)
            for idx in edge_indices:
                if 1 <= idx <= num_edges:
                    edge = edge_map.FindKey(idx)
                    edges.append(topods.Edge(edge))

        return edges

    @staticmethod
    def validate_fillet(
        shape: TopoDS_Shape,
        feature: FilletFeature
    ) -> tuple[bool, list[str]]:
        """
        Pre-validate fillet before application.

        Args:
            shape: Target solid
            feature: FilletFeature

        Returns:
            (is_valid, error_messages)
        """
        errors = []

        # Check radius is reasonable
        if feature.radius <= 0:
            errors.append("Fillet radius must be positive")
        elif feature.radius > 100:
            errors.append(f"Very large fillet radius ({feature.radius}mm) - verify intent")

        # Check edges exist if specified
        if feature.edge_indices is not None:
            edge_map = TopTools_IndexedMapOfShape()
            topexp.MapShapes(shape, TopAbs_EDGE, edge_map)
            max_edge = edge_map.Size() if hasattr(edge_map, 'Size') else edge_map.Extent()

            for idx in feature.edge_indices:
                if idx < 1 or idx > max_edge:
                    errors.append(f"Edge index {idx} out of range (1-{max_edge})")

        return len(errors) == 0, errors


def apply_fillet(shape: TopoDS_Shape, feature: FilletFeature) -> TopoDS_Shape:
    """Convenience function for applying fillet"""
    return FilletChamferOperations.apply_fillet(shape, feature)


def apply_chamfer(shape: TopoDS_Shape, feature: ChamferFeature) -> TopoDS_Shape:
    """Convenience function for applying chamfer"""
    return FilletChamferOperations.apply_chamfer(shape, feature)
