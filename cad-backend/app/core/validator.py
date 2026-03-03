"""
Geometric validation layer - fail-fast on impossible/unsafe geometry.
Three validation levels:
1. Schema validation (Pydantic) - data types, ranges
2. Geometric validation (pre-build) - mathematical feasibility
3. Topology validation (post-build) - OCCT shape validity
"""
from typing import List, Tuple
from app.schemas.feature_schema import (
    PartDefinition,
    Feature,
    FeatureType,
    RevolveFeature,
    HoleFeature,
    FilletFeature,
    ChamferFeature,
    ValidationResult,
)


class GeometricValidator:
    """
    Validates parametric definitions before geometry generation.
    Prevents invalid CAD operations that would fail in OCCT or produce defective parts.
    """

    @staticmethod
    def validate_part(part_def: PartDefinition) -> ValidationResult:
        """
        Complete part validation before geometry generation.

        Args:
            part_def: PartDefinition to validate

        Returns:
            ValidationResult with errors/warnings
        """
        errors: List[str] = []
        warnings: List[str] = []

        # 1. Check feature tree structure
        base_features = [
            f for f in part_def.features
            if f.type in [FeatureType.REVOLVE, FeatureType.EXTRUDE]
        ]

        if not base_features:
            errors.append("Part must have at least one base feature (revolve or extrude)")

        # 2. Validate each feature individually
        for i, feature in enumerate(part_def.features):
            feature_errors, feature_warnings = GeometricValidator._validate_feature(feature, i)
            errors.extend(feature_errors)
            warnings.extend(feature_warnings)

        # 3. Check feature dependencies (fillets must come after base features)
        GeometricValidator._validate_feature_order(part_def.features, errors, warnings)

        # 4. Check for potential manufacturing issues
        GeometricValidator._check_manufacturing_constraints(part_def, warnings)

        return ValidationResult(
            valid=len(errors) == 0,
            errors=errors,
            warnings=warnings,
            part_definition=part_def if len(errors) == 0 else None
        )

    @staticmethod
    def _validate_feature(feature: Feature, index: int) -> Tuple[List[str], List[str]]:
        """
        Validate individual feature for geometric correctness.

        Args:
            feature: Feature to validate
            index: Feature index in tree (for error messages)

        Returns:
            (errors, warnings)
        """
        errors = []
        warnings = []

        feature_label = f"Feature {index} ({feature.type})"

        # Feature-specific validation
        if feature.type == FeatureType.REVOLVE:
            e, w = GeometricValidator._validate_revolve(feature, feature_label)
            errors.extend(e)
            warnings.extend(w)

        elif feature.type == FeatureType.HOLE:
            e, w = GeometricValidator._validate_hole(feature, feature_label)
            errors.extend(e)
            warnings.extend(w)

        elif feature.type == FeatureType.FILLET:
            e, w = GeometricValidator._validate_fillet(feature, feature_label)
            errors.extend(e)
            warnings.extend(w)

        elif feature.type == FeatureType.CHAMFER:
            e, w = GeometricValidator._validate_chamfer(feature, feature_label)
            errors.extend(e)
            warnings.extend(w)

        return errors, warnings

    @staticmethod
    def _validate_revolve(feature: RevolveFeature, label: str) -> Tuple[List[str], List[str]]:
        """Validate revolve feature"""
        errors = []
        warnings = []

        # Check profile point count
        if len(feature.profile.points) < 3:
            errors.append(f"{label}: Profile requires at least 3 points")

        # Check profile planarity (for Z-axis revolution)
        points = feature.profile.points
        z_values = [p.z for p in points]
        if max(z_values) - min(z_values) > 0.01:
            warnings.append(f"{label}: Profile points span Z-axis - may not be planar")

        # Check for degenerate profile (all points collinear)
        if len(points) >= 3:
            # For Z-axis revolution, check XZ plane (not XY)
            # Profile is in XZ plane (Y constant) or YZ plane (X constant)
            p0, p1, p2 = points[0], points[1], points[2]

            # Determine which plane: check if Y is constant or X is constant
            y_constant = all(abs(p.y - points[0].y) < 1e-6 for p in points)
            x_constant = all(abs(p.x - points[0].x) < 1e-6 for p in points)

            if y_constant:
                # Profile in XZ plane - check collinearity in XZ
                dx1, dz1 = p1.x - p0.x, p1.z - p0.z
                dx2, dz2 = p2.x - p0.x, p2.z - p0.z
                cross = abs(dx1 * dz2 - dz1 * dx2)
            elif x_constant:
                # Profile in YZ plane - check collinearity in YZ
                dy1, dz1 = p1.y - p0.y, p1.z - p0.z
                dy2, dz2 = p2.y - p0.y, p2.z - p0.z
                cross = abs(dy1 * dz2 - dz1 * dy2)
            else:
                # Not in a proper plane for Z-axis revolution
                errors.append(f"{label}: Profile not in XZ or YZ plane for Z-axis revolution")
                cross = 1.0  # Skip collinearity check

            if cross < 1e-6:
                errors.append(f"{label}: Profile points are collinear (no area)")

        # Check minimum radius (manufacturability)
        import math
        min_radius = min(math.sqrt(p.x**2 + p.y**2) for p in points)
        if min_radius < 0.5:
            warnings.append(f"{label}: Very small radius ({min_radius:.3f}mm) - check tooling capability")

        # Check angle
        if feature.angle <= 0:
            errors.append(f"{label}: Revolution angle must be positive")

        return errors, warnings

    @staticmethod
    def _validate_hole(feature: HoleFeature, label: str) -> Tuple[List[str], List[str]]:
        """Validate hole feature"""
        errors = []
        warnings = []

        # Diameter checks
        if feature.diameter <= 0:
            errors.append(f"{label}: Hole diameter must be positive")
        elif feature.diameter < 0.5:
            warnings.append(f"{label}: Very small hole diameter ({feature.diameter}mm) - standard drills start at 0.5mm")
        elif feature.diameter > 200:
            warnings.append(f"{label}: Large hole diameter ({feature.diameter}mm) - may require boring/reaming")

        # Depth checks for blind holes
        if feature.hole_type.value == "blind":
            if feature.depth is None:
                errors.append(f"{label}: Blind hole requires depth specification")
            elif feature.depth <= 0:
                errors.append(f"{label}: Hole depth must be positive")
            else:
                # Depth-to-diameter ratio (drilling limit)
                ratio = feature.depth / feature.diameter
                if ratio > 10:
                    warnings.append(
                        f"{label}: High depth-to-diameter ratio ({ratio:.1f}:1) - "
                        "standard drills limited to 10:1, may need deep hole tooling"
                    )

        return errors, warnings

    @staticmethod
    def _validate_fillet(feature: FilletFeature, label: str) -> Tuple[List[str], List[str]]:
        """Validate fillet feature"""
        errors = []
        warnings = []

        if feature.radius <= 0:
            errors.append(f"{label}: Fillet radius must be positive")
        elif feature.radius < 0.1:
            warnings.append(f"{label}: Very small fillet ({feature.radius}mm) - may be sharp edge")
        elif feature.radius > 50:
            warnings.append(f"{label}: Large fillet ({feature.radius}mm) - verify intent")

        return errors, warnings

    @staticmethod
    def _validate_chamfer(feature: ChamferFeature, label: str) -> Tuple[List[str], List[str]]:
        """Validate chamfer feature"""
        errors = []
        warnings = []

        if feature.distance <= 0:
            errors.append(f"{label}: Chamfer distance must be positive")

        if feature.angle <= 0 or feature.angle >= 90:
            errors.append(f"{label}: Chamfer angle must be between 0° and 90°")

        return errors, warnings

    @staticmethod
    def _validate_feature_order(features: List[Feature], errors: List[str], warnings: List[str]):
        """
        Validate logical feature order (e.g., fillets/chamfers after base features).
        """
        has_base = False

        for i, feature in enumerate(features):
            if feature.type in [FeatureType.REVOLVE, FeatureType.EXTRUDE]:
                has_base = True

            # Fillets/chamfers require existing geometry
            if feature.type in [FeatureType.FILLET, FeatureType.CHAMFER]:
                if not has_base:
                    errors.append(
                        f"Feature {i} ({feature.type}): Cannot apply fillet/chamfer before base geometry"
                    )

    @staticmethod
    def _check_manufacturing_constraints(part_def: PartDefinition, warnings: List[str]):
        """
        Check manufacturing feasibility (soft warnings).
        """
        # Check for thin walls (revolve features)
        for feature in part_def.features:
            if feature.type == FeatureType.REVOLVE:
                points = feature.profile.points
                # Check for thin sections (distance between consecutive radii)
                for i in range(len(points) - 1):
                    import math
                    r1 = math.sqrt(points[i].x**2 + points[i].y**2)
                    r2 = math.sqrt(points[i+1].x**2 + points[i+1].y**2)
                    wall_thickness = abs(r2 - r1)
                    if 0 < wall_thickness < 1.0:
                        warnings.append(
                            f"Thin wall detected ({wall_thickness:.2f}mm) - "
                            "minimum recommended thickness is 1.0mm for machining"
                        )

        # Count holes (for manufacturing planning)
        hole_count = sum(1 for f in part_def.features if f.type == FeatureType.HOLE)
        if hole_count > 10:
            warnings.append(f"Part has {hole_count} holes - verify machining time and tooling")


def validate_part_definition(part_def: PartDefinition) -> ValidationResult:
    """
    Convenience function for part validation.

    Args:
        part_def: PartDefinition to validate

    Returns:
        ValidationResult

    Example:
        >>> result = validate_part_definition(part_def)
        >>> if not result.valid:
        >>>     print(f"Errors: {result.errors}")
        >>> if result.warnings:
        >>>     print(f"Warnings: {result.warnings}")
    """
    return GeometricValidator.validate_part(part_def)
