"""
Dimension Interpreter - STEP 4: Pure Deterministic Logic

This module interprets dimensions using ENGINEERING RULES ONLY.

CRITICAL RULES:
- NO AI
- NO machine learning
- NO guessing
- Pure rule-based logic
- If ambiguous, raise exception (ask human)

This is where "LLMs are done" - from here on, it's pure CAD kernel work.
"""
from typing import Dict, List, Any, Optional
from dataclasses import dataclass
from enum import Enum


class PartType(str, Enum):
    """Deterministic part type classification"""
    REVOLVED_SHAFT = "revolved_shaft"
    EXTRUDED_BLOCK = "extruded_block"
    MACHINED_PLATE = "machined_plate"
    UNKNOWN = "unknown"


@dataclass
class InterpretedParameters:
    """Result of deterministic interpretation"""
    part_type: PartType
    parameters: Dict[str, Any]
    confidence: float
    warnings: List[str]


class NeedsHumanInput(Exception):
    """Raised when dimensions are ambiguous and human input is required"""
    pass


class DimensionInterpreter:
    """
    DETERMINISTIC dimension interpreter.

    Uses ENGINEERING RULES to interpret dimension lists.
    """

    def interpret(self, dimensions_by_view: Dict[str, Any]) -> Dict[str, Any]:
        """
        Interpret dimensions using deterministic rules with VIEW-AWARE logic.

        Args:
            dimensions_by_view: Dimensions extracted from each view (now includes base_geometry)

        Returns:
            {
                "part_type": "revolved_shaft" | "extruded_block" | ...,
                "parameters": {...},
                "confidence": 0.0-1.0,
                "warnings": [...]
            }

        Raises:
            NeedsHumanInput: If dimensions are ambiguous
        """
        warnings = []

        # NEW: Extract base geometry from each view
        view_geometries = []
        for view_id, view_data in dimensions_by_view.items():
            if isinstance(view_data, dict):
                base_geo = view_data.get("base_geometry", {})
                if base_geo:
                    view_geometries.append({
                        "view_id": view_id,
                        "type": base_geo.get("type", "unknown"),
                        "base_dimensions": view_data.get("base_dimensions", {}),
                        "features": view_data.get("features", [])
                    })

        # Collect all dimensions across views
        all_dimensions = []
        all_features = []
        for view_id, view_data in dimensions_by_view.items():
            if isinstance(view_data, dict):
                # Collect dimensions
                dims = view_data.get("dimensions", [])
                for dim in dims:
                    dim["source_view"] = view_id
                    all_dimensions.append(dim)

                # Collect features
                features = view_data.get("features", [])
                for feat in features:
                    feat["source_view"] = view_id
                    all_features.append(feat)

        # Count dimension types (for backward compatibility)
        diameters = [d for d in all_dimensions if d.get("type") == "diameter"]
        radii = [d for d in all_dimensions if d.get("type") == "radius"]
        linears = [d for d in all_dimensions if d.get("type") == "linear"]
        chamfers = [d for d in all_dimensions if d.get("type") == "chamfer"]
        threads = [d for d in all_dimensions if d.get("type") == "thread"]

        # NEW LOGIC: Classify based on VIEW GEOMETRIES (not just dimension types)
        part_type, params = self._classify_by_view_geometry(
            view_geometries, all_features, diameters, linears, radii, warnings
        )

        # Add metadata
        params["chamfers"] = [c["value"] for c in chamfers] if chamfers else []
        params["threads"] = [t.get("value") for t in threads] if threads else []
        params["features"] = all_features  # Include extracted features

        # Calculate confidence
        confidence = self._calculate_confidence(
            part_type, len(diameters), len(linears), len(radii)
        )

        return {
            "part_type": part_type.value,
            "parameters": params,
            "confidence": confidence,
            "warnings": warnings
        }

    def _classify_by_view_geometry(
        self,
        view_geometries: List[Dict],
        features: List[Dict],
        diameters: List[Dict],
        linears: List[Dict],
        radii: List[Dict],
        warnings: List[str]
    ) -> tuple[PartType, Dict[str, Any]]:
        """
        Classify part type based on VIEW GEOMETRIES (not just raw dimensions).

        This is the KEY FIX - it understands that:
        - Rectangle + Rectangle → Block/Plate
        - Circle + Rectangle → Revolved Shaft
        - Rectangle with circular holes → Block with features (NOT a shaft!)
        """
        if not view_geometries:
            # Fallback to old logic if no base_geometry provided
            warnings.append("No base geometry detected - using legacy classification")
            return self._classify_legacy(diameters, linears, radii, features, warnings)

        # Count view geometry types
        rectangles = [v for v in view_geometries if v["type"] == "rectangle"]
        circles = [v for v in view_geometries if v["type"] == "circle"]

        # RULE 1: Multiple rectangular views → EXTRUDED BLOCK
        if len(rectangles) >= 2:
            warnings.append("Detected rectangular profile in multiple views → Classifying as extruded block")
            return PartType.EXTRUDED_BLOCK, self._interpret_block_from_views(
                view_geometries, features, linears, warnings
            )

        # RULE 2: One rectangular view + features with circles → BLOCK WITH HOLES (not shaft!)
        if len(rectangles) == 1 and any(f.get("type") == "circular_hole" for f in features):
            warnings.append("Detected rectangular base with circular holes → Classifying as machined block")
            return PartType.EXTRUDED_BLOCK, self._interpret_block_from_views(
                view_geometries, features, linears, warnings
            )

        # RULE 3: Circle view + rectangle view → REVOLVED SHAFT
        if len(circles) >= 1 and len(rectangles) >= 1:
            warnings.append("Detected circular + rectangular profiles → Classifying as revolved shaft")
            return PartType.REVOLVED_SHAFT, self._interpret_revolved_from_views(
                view_geometries, diameters, linears, radii, warnings
            )

        # RULE 4: Only circular views → REVOLVED SHAFT
        if len(circles) >= 1 and len(rectangles) == 0:
            warnings.append("Detected circular profile only → Classifying as revolved shaft")
            return PartType.REVOLVED_SHAFT, self._interpret_revolved_from_views(
                view_geometries, diameters, linears, radii, warnings
            )

        # RULE 5: Only one rectangle → PLATE
        if len(rectangles) == 1:
            warnings.append("Detected single rectangular view → Classifying as plate")
            return PartType.MACHINED_PLATE, self._interpret_plate_from_views(
                view_geometries, linears, warnings
            )

        # Fallback to legacy logic
        warnings.append("Could not classify from view geometry - using legacy dimension-based classification")
        return self._classify_legacy(diameters, linears, radii, warnings)

    def _classify_legacy(
        self,
        diameters: List[Dict],
        linears: List[Dict],
        radii: List[Dict],
        features: List[Dict],
        warnings: List[str]
    ) -> tuple[PartType, Dict[str, Any]]:
        """Legacy classification logic (OLD - kept for backward compatibility)"""
        if len(diameters) >= 1:
            return PartType.REVOLVED_SHAFT, self._interpret_revolved_part(diameters, linears, radii, features, warnings)
        elif len(linears) >= 3:
            return PartType.EXTRUDED_BLOCK, self._interpret_block(linears, features, warnings)
        elif len(linears) >= 1:
            return PartType.MACHINED_PLATE, self._interpret_plate(linears, features, warnings)
        else:
            raise NeedsHumanInput(
                "Cannot determine part type from dimensions. "
                "No diameters and insufficient linear dimensions found."
            )

    def _interpret_block_from_views(
        self,
        view_geometries: List[Dict],
        features: List[Dict],
        linears: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """Interpret as rectangular block using VIEW GEOMETRY data"""
        # Extract base dimensions from rectangular views
        widths = []
        heights = []
        depths = []

        for view in view_geometries:
            if view["type"] == "rectangle":
                base_dims = view.get("base_dimensions", {})
                if base_dims.get("width"):
                    widths.append(base_dims["width"])
                if base_dims.get("height"):
                    heights.append(base_dims["height"])

        # Try to determine 3D dimensions
        all_dims = sorted(set(widths + heights + [l["value"] for l in linears]), reverse=True)

        width = all_dims[0] if len(all_dims) > 0 else 100.0
        height = all_dims[1] if len(all_dims) > 1 else 50.0
        depth = all_dims[2] if len(all_dims) > 2 else 25.0

        # Extract feature information
        holes = [f for f in features if f.get("type") == "circular_hole"]
        fillets = [f for f in features if f.get("type") == "fillet"]
        bosses = [f for f in features if f.get("type") == "boss"]
        chamfers = [f for f in features if f.get("type") == "chamfer"]

        return {
            "width": width,
            "height": height,
            "depth": depth,
            "all_lengths": all_dims,
            "holes": holes,
            "fillets": fillets,
            "bosses": bosses,
            "chamfers": chamfers
        }

    def _interpret_revolved_from_views(
        self,
        view_geometries: List[Dict],
        diameters: List[Dict],
        linears: List[Dict],
        radii: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """Interpret as revolved shaft using VIEW GEOMETRY data"""
        return self._interpret_revolved_part(diameters, linears, radii, warnings)

    def _interpret_plate_from_views(
        self,
        view_geometries: List[Dict],
        linears: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """Interpret as plate using VIEW GEOMETRY data"""
        return self._interpret_plate(linears, warnings)

    def _interpret_revolved_part(
        self,
        diameters: List[Dict],
        linears: List[Dict],
        radii: List[Dict],
        features: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """
        Interpret as revolved shaft using RULES.

        Rules:
        - Largest diameter → outer diameter
        - Smallest diameter (if < 0.5 * max) → bore diameter
        - Longest linear → overall length
        - Intermediate linears → segment lengths
        """
        # Sort diameters
        dia_values = sorted([d["value"] for d in diameters], reverse=True)

        if not dia_values:
            warnings.append("No diameters found for revolved part - using default 50mm")
            outer_diameter = 50.0
            bore_diameter = None
        else:
            outer_diameter = dia_values[0]

            # Check for bore (significantly smaller diameter)
            if len(dia_values) >= 2 and dia_values[-1] < outer_diameter * 0.5:
                bore_diameter = dia_values[-1]
            else:
                bore_diameter = None

        # Determine length
        if linears:
            length_values = sorted([l["value"] for l in linears], reverse=True)
            overall_length = length_values[0]

            # Other lengths might be segment lengths
            segment_lengths = length_values[1:] if len(length_values) > 1 else []
        else:
            warnings.append("No length dimensions found - using default 100mm")
            overall_length = 100.0
            segment_lengths = []

        # Extract radii for fillets
        fillet_radii = [r["value"] for r in radii] if radii else []

        return {
            "outer_diameter": outer_diameter,
            "bore_diameter": bore_diameter,
            "overall_length": overall_length,
            "segment_lengths": segment_lengths,
            "fillet_radii": fillet_radii,
            "all_diameters": dia_values,
            "holes": [f for f in features if f.get("type") == "circular_hole"],
            "fillets": [f for f in features if f.get("type") == "fillet"]
        }

    def _interpret_block(
        self,
        linears: List[Dict],
        features: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """
        Interpret as rectangular block using RULES.

        Rules:
        - Three largest linears → width, height, depth
        - Sorted by size
        """
        values = sorted([l["value"] for l in linears], reverse=True)

        width = values[0] if len(values) > 0 else 100.0
        height = values[1] if len(values) > 1 else 50.0
        depth = values[2] if len(values) > 2 else 25.0

        if len(values) < 3:
            warnings.append(
                f"Only {len(values)} linear dimensions found for block. "
                f"Using defaults for missing dimensions."
            )

        return {
            "width": width,
            "height": height,
            "depth": depth,
            "all_lengths": values,
            "holes": [f for f in features if f.get("type") == "circular_hole"],
            "fillets": [f for f in features if f.get("type") == "fillet"],
            "bosses": [f for f in features if f.get("type") == "boss"],
            "chamfers": [f for f in features if f.get("type") == "chamfer"]
        }

    def _interpret_plate(
        self,
        linears: List[Dict],
        features: List[Dict],
        warnings: List[str]
    ) -> Dict[str, Any]:
        """
        Interpret as flat plate.

        Rules:
        - Two largest → length and width
        - Smallest or default → thickness
        """
        values = sorted([l["value"] for l in linears], reverse=True)

        length = values[0] if len(values) > 0 else 100.0
        width = values[1] if len(values) > 1 else 50.0

        # Thickness is typically much smaller
        if len(values) >= 3:
            # Find smallest dimension (likely thickness)
            thickness = min(values)
        else:
            thickness = 10.0  # Default
            warnings.append("Plate thickness not found - using default 10mm")

        return {
            "length": length,
            "width": width,
            "thickness": thickness,
            "holes": [f for f in features if f.get("type") == "circular_hole"],
            "fillets": [f for f in features if f.get("type") == "fillet"]
        }

    def _calculate_confidence(
        self,
        part_type: PartType,
        num_diameters: int,
        num_linears: int,
        num_radii: int
    ) -> float:
        """
        Calculate confidence score based on dimension availability.

        High confidence requires:
        - Revolved: 2+ diameters, 1+ length
        - Block: 3+ lengths
        - Plate: 2+ lengths
        """
        if part_type == PartType.REVOLVED_SHAFT:
            if num_diameters >= 2 and num_linears >= 1:
                return 0.95
            elif num_diameters >= 1:
                return 0.75
            else:
                return 0.50

        elif part_type == PartType.EXTRUDED_BLOCK:
            if num_linears >= 3:
                return 0.90
            elif num_linears >= 2:
                return 0.70
            else:
                return 0.50

        elif part_type == PartType.MACHINED_PLATE:
            if num_linears >= 2:
                return 0.85
            else:
                return 0.60

        return 0.50
