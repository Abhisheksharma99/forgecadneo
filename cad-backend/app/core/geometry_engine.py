"""
Core geometry engine - orchestrates feature tree execution.
Converts validated PartDefinition into exact B-Rep solid.
"""
from typing import Optional
from OCC.Core.TopoDS import TopoDS_Shape

from app.schemas.feature_schema import (
    PartDefinition,
    Feature,
    FeatureType,
    RevolveFeature,
    ExtrudeFeature,
    HoleFeature,
    SlotFeature,
    FilletFeature,
    ChamferFeature,
)
from app.geometry.features.revolve import build_revolve
from app.geometry.features.extrude import build_extrude
from app.geometry.features.holes import build_hole_cutter
from app.geometry.features.slots import build_slot_cutter
from app.geometry.operations.booleans import apply_cut, apply_fuse
from app.geometry.operations.fillets import apply_fillet, apply_chamfer
from app.geometry.primitives.base import validate_shape


class GeometryEngine:
    """
    Deterministic B-Rep geometry compiler.
    Executes validated feature tree to produce exact CAD solid.
    """

    def __init__(self):
        self.current_shape: Optional[TopoDS_Shape] = None

    def build_part(self, part_def: PartDefinition) -> TopoDS_Shape:
        """
        Execute feature tree to generate final B-Rep solid.

        Args:
            part_def: Validated PartDefinition

        Returns:
            TopoDS_Shape (exact B-Rep solid)

        Raises:
            ValueError: If any feature build fails
        """
        if not part_def.features:
            raise ValueError("Cannot build part with no features")

        self.current_shape = None

        # Execute features in order
        for i, feature in enumerate(part_def.features):
            if feature.suppressed:
                continue

            try:
                self._apply_feature(feature, i)
            except Exception as e:
                raise ValueError(f"Failed to apply feature {i} ({feature.type}): {str(e)}")

        if self.current_shape is None:
            raise ValueError("No geometry was generated (all features may be suppressed)")

        # Final validation
        is_valid, errors = validate_shape(self.current_shape)
        if not is_valid:
            raise ValueError(f"Final shape validation failed: {', '.join(errors)}")

        return self.current_shape

    def _apply_feature(self, feature: Feature, index: int):
        """
        Apply single feature to current shape.

        Args:
            feature: Feature to apply
            index: Feature index (for error reporting)
        """
        feature_type = feature.type

        # BASE FEATURES (create initial solid)
        if feature_type == FeatureType.REVOLVE:
            shape = self._build_revolve(feature)
            if self.current_shape is None:
                self.current_shape = shape
            else:
                # Multiple base features = union
                self.current_shape = apply_fuse(self.current_shape, shape)

        elif feature_type == FeatureType.EXTRUDE:
            shape = self._build_extrude(feature)
            if self.current_shape is None:
                self.current_shape = shape
            else:
                self.current_shape = apply_fuse(self.current_shape, shape)

        # SUBTRACTIVE FEATURES (boolean cuts)
        elif feature_type == FeatureType.HOLE:
            if self.current_shape is None:
                raise ValueError(f"Cannot apply hole (feature {index}) without base geometry")
            self._apply_hole(feature)

        elif feature_type == FeatureType.SLOT:
            if self.current_shape is None:
                raise ValueError(f"Cannot apply slot (feature {index}) without base geometry")
            self._apply_slot(feature)

        # EDGE FEATURES (fillets/chamfers)
        elif feature_type == FeatureType.FILLET:
            if self.current_shape is None:
                raise ValueError(f"Cannot apply fillet (feature {index}) without base geometry")
            self._apply_fillet(feature)

        elif feature_type == FeatureType.CHAMFER:
            if self.current_shape is None:
                raise ValueError(f"Cannot apply chamfer (feature {index}) without base geometry")
            self._apply_chamfer(feature)

        else:
            raise NotImplementedError(f"Feature type {feature_type} not implemented")

    def _build_revolve(self, feature: RevolveFeature) -> TopoDS_Shape:
        """Build revolve feature (base solid)"""
        return build_revolve(feature)

    def _build_extrude(self, feature: ExtrudeFeature) -> TopoDS_Shape:
        """Build extrude feature (base solid)"""
        return build_extrude(feature)

    def _apply_hole(self, feature: HoleFeature):
        """Apply hole feature (boolean cut)"""
        cutter = build_hole_cutter(feature, self.current_shape)
        self.current_shape = apply_cut(self.current_shape, cutter)

    def _apply_slot(self, feature: SlotFeature):
        """Apply slot feature (boolean cut)"""
        cutter = build_slot_cutter(feature, self.current_shape)
        self.current_shape = apply_cut(self.current_shape, cutter)

    def _apply_fillet(self, feature: FilletFeature):
        """Apply fillet to edges"""
        try:
            self.current_shape = apply_fillet(self.current_shape, feature)
        except Exception as e:
            # Fillets/chamfers can fail if edges don't exist or are unsuitable
            # Log warning but continue - these are cosmetic features
            import warnings
            warnings.warn(f"Fillet application failed (non-critical): {str(e)}")
            print(f"⚠️  Skipping fillet (radius={feature.radius}mm): {str(e)}")

    def _apply_chamfer(self, feature: ChamferFeature):
        """Apply chamfer to edges"""
        try:
            self.current_shape = apply_chamfer(self.current_shape, feature)
        except Exception as e:
            # Fillets/chamfers can fail if edges don't exist or are unsuitable
            # Log warning but continue - these are cosmetic features
            import warnings
            warnings.warn(f"Chamfer application failed (non-critical): {str(e)}")
            print(f"⚠️  Skipping chamfer (distance={feature.distance}mm): {str(e)}")


def build_part_geometry(part_def: PartDefinition) -> TopoDS_Shape:
    """
    Convenience function to build geometry from part definition.

    Args:
        part_def: Validated PartDefinition

    Returns:
        TopoDS_Shape (exact B-Rep solid)

    Example:
        >>> from app.schemas.feature_schema import PartDefinition
        >>> from app.core.validator import validate_part_definition
        >>>
        >>> # Create part definition
        >>> part_def = PartDefinition(...)
        >>>
        >>> # Validate before building
        >>> result = validate_part_definition(part_def)
        >>> if not result.valid:
        >>>     raise ValueError(f"Invalid part: {result.errors}")
        >>>
        >>> # Build geometry
        >>> shape = build_part_geometry(part_def)
    """
    engine = GeometryEngine()
    return engine.build_part(part_def)
