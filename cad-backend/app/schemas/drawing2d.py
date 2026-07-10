"""app/schemas/drawing2d.py — Pydantic models for the 2D drawing API (P2.2).

These are documentation/validation models for the drawing endpoint.
The actual response for SVG format is a plain dict; for DXF it is a FileResponse.
"""
from __future__ import annotations

from typing import List, Optional
from pydantic import BaseModel, Field


class DrawingResult(BaseModel):
    """Embedded in the SVG success response."""
    svg: str = Field(..., description="Full SVG document string")
    scale_label: str = Field(..., description="ISO 5455 scale label, e.g. '1:2'")
    sheet: str = Field(..., description="Paper size used: 'A4' or 'A3'")
    views: List[str] = Field(..., description="View names rendered, e.g. ['front','top','right','iso']")
    source_kind: str = Field(..., description="'brep' (STEP) or 'mesh' (STL)")
    warnings: List[str] = Field(default_factory=list, description="Advisory messages")


class DrawingSVGResponse(BaseModel):
    """Response body for format=svg."""
    success: bool = True
    drawing: DrawingResult


class DrawingGenerateParams(BaseModel):
    """Form parameters for POST /api/drawings/generate (documentation only)."""
    views: str = Field(
        "front,top,right,iso",
        description="Comma-separated view names: front, top, right, iso",
    )
    sheet: str = Field("A4", description="Sheet size: 'A4' or 'A3'")
    format: str = Field("svg", description="Output format: 'svg' or 'dxf'")
    include_hidden: bool = Field(True, description="Include hidden lines in output")
    include_dimensions: bool = Field(True, description="Add auto-dimensions")
    part_name: Optional[str] = Field(None, description="Part name for title block")
