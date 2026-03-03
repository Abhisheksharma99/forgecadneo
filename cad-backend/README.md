# ForgeCadNeo Geometry Engine

**Production-grade B-Rep CAD kernel for manufacturing-correct geometry generation.**

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    PARAMETRIC INPUT (JSON)                   │
│         AI/UI provides structured feature definitions        │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  VALIDATION LAYER (Pydantic)                 │
│   • Schema validation                                        │
│   • Geometric feasibility checks                             │
│   • Manufacturing constraint warnings                        │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│               GEOMETRY ENGINE (pythonOCC/OCCT)               │
│   • Feature builders (revolve, extrude, hole, etc.)          │
│   • Boolean operations (cut, fuse, intersect)                │
│   • Edge operations (fillet, chamfer)                        │
│   • Exact B-Rep topology (NO MESHING)                        │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  EXPORT LAYER (STEP/IGES/STL)                │
│   • STEP AP214 (primary manufacturing format)                │
│   • IGES 5.3 (legacy system compatibility)                   │
│   • STL (visualization preview only)                         │
└─────────────────────────────────────────────────────────────┘
```

## Technology Stack

- **CAD Kernel**: OpenCASCADE (OCCT) via pythonOCC-core 7.7+
- **Web Framework**: FastAPI + Uvicorn
- **Validation**: Pydantic v2
- **Language**: Python 3.11
- **Container**: Docker + Docker Compose

## Core Constraints (Non-Negotiable)

1. **Geometry source of truth**: All CAD geometry MUST be generated using OCCT B-Rep
2. **No mesh-based geometry**: Three.js/meshes are ONLY for visualization
3. **Manufacturing-grade exports**: STEP/IGES files must open cleanly in UG NX, SolidWorks, Fusion 360
4. **AI safety**: AI generates structured parameters ONLY, never raw geometry
5. **Fail-fast validation**: Invalid geometry definitions rejected before OCCT operations

## Installation

### Method 1: Docker (Recommended)

```bash
# Build and run
docker-compose up --build

# API will be available at http://localhost:8000
# Documentation: http://localhost:8000/docs
```

### Method 2: Conda Environment

```bash
# Create conda environment with pythonOCC
conda create -n cadenv python=3.11
conda activate cadenv
conda install -c conda-forge pythonocc-core=7.7.2

# Install Python dependencies
pip install -r requirements.txt

# Run server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## API Usage

### 1. Validate Part Definition

```bash
curl -X POST http://localhost:8000/api/geometry/validate \
  -H "Content-Type: application/json" \
  -d @examples/shaft_with_hole.json
```

### 2. Generate Geometry + Export

```bash
curl -X POST http://localhost:8000/api/geometry/generate \
  -H "Content-Type: application/json" \
  -d '{
    "part_definition": { ... },
    "export_formats": ["step", "iges", "stl"],
    "tessellation_quality": 0.1
  }'
```

**Response:**
```json
{
  "success": true,
  "part_name": "shaft_001",
  "files": {
    "step": "/tmp/forgecadneo/exports/shaft_001_20240115_a1b2c3d4/shaft_001.step",
    "iges": "/tmp/forgecadneo/exports/shaft_001_20240115_a1b2c3d4/shaft_001.iges",
    "stl": "/tmp/forgecadneo/exports/shaft_001_20240115_a1b2c3d4/shaft_001.stl"
  },
  "validation": {
    "valid": true,
    "errors": [],
    "warnings": ["Thin wall detected (0.8mm) - minimum recommended is 1.0mm"]
  }
}
```

## Example: Simple Shaft with Hole

```json
{
  "name": "shaft_001",
  "units": "mm",
  "material": {
    "name": "AISI 1045",
    "density": 7.85
  },
  "features": [
    {
      "type": "revolve",
      "profile": {
        "points": [
          {"x": 0, "y": 0, "z": 0},
          {"x": 25, "y": 0, "z": 0},
          {"x": 25, "y": 0, "z": 100},
          {"x": 0, "y": 0, "z": 100}
        ],
        "closed": true
      },
      "angle": 360
    },
    {
      "type": "hole",
      "center": {"x": 0, "y": 0, "z": 50},
      "diameter": 10,
      "hole_type": "through",
      "direction": {"x": 1, "y": 0, "z": 0}
    },
    {
      "type": "fillet",
      "radius": 2.0
    }
  ]
}
```

This produces:
- Ø50mm cylinder, 100mm long
- Ø10mm transverse hole at Z=50
- R2 fillets on all edges

## Supported Features

### Base Features (Create Solids)
- ✅ **Revolve**: Axisymmetric turned parts
- 🚧 **Extrude**: Prismatic parts (planned)

### Subtractive Features (Boolean Cuts)
- ✅ **Hole**: Through/blind cylindrical holes
- 🚧 **Slot**: Rectangular/rounded slots (planned)
- 🚧 **Keyway**: Standard keyway cuts (planned)

### Edge Features
- ✅ **Fillet**: Constant-radius edge blending
- ✅ **Chamfer**: Angled edge breaks

### Advanced (Future)
- 🚧 **Taper**: Conical surfaces
- 🚧 **Thread**: ISO metric threads
- 🚧 **Pattern**: Linear/circular feature arrays

## Validation Levels

### 1. Schema Validation (Pydantic)
- Data types, ranges, required fields
- Automatic on JSON ingestion

### 2. Geometric Validation (Pre-Build)
- Mathematical feasibility (profile planarity, no self-intersections)
- Manufacturing constraints (drill sizes, depth-to-diameter ratios)
- Feature order logic (fillets after base features)

### 3. Topology Validation (Post-Build)
- OCCT BRepCheck_Analyzer
- No gaps, no invalid faces, manifold solid

## File Export Details

### STEP AP214 (Primary)
- **Standard**: ISO 10303-214 (Automotive Design)
- **Units**: Millimeters
- **Precision**: 1e-6 mm (1 nanometer)
- **Compatibility**: UG NX, SolidWorks, Fusion 360, CATIA, Creo

### IGES 5.3 (Legacy)
- **Standard**: IGES 5.3 with B-Rep solids (entity 186)
- **Use Case**: Older CAM systems, legacy workflows
- **Note**: STEP preferred for modern systems

### STL (Visualization Only)
- **Purpose**: 3D preview, rendering, NOT manufacturing
- **Quality**: Adjustable tessellation (0.001 = high, 1.0 = low)
- **Warning**: Mesh approximation - use STEP for CNC

## Project Structure

```
cad-backend/
├── app/
│   ├── api/
│   │   └── geometry.py          # FastAPI endpoints
│   ├── core/
│   │   ├── geometry_engine.py   # Feature tree executor
│   │   └── validator.py         # Geometric validation
│   ├── geometry/
│   │   ├── primitives/
│   │   │   └── base.py          # OCCT primitive builders
│   │   ├── features/
│   │   │   ├── revolve.py       # Revolve feature
│   │   │   └── holes.py         # Hole feature
│   │   └── operations/
│   │       ├── booleans.py      # Cut, fuse, intersect
│   │       └── fillets.py       # Fillet, chamfer
│   ├── exporters/
│   │   ├── step_exporter.py     # STEP AP214 export
│   │   ├── iges_exporter.py     # IGES 5.3 export
│   │   └── stl_exporter.py      # STL tessellation
│   ├── schemas/
│   │   └── feature_schema.py    # Pydantic models
│   └── main.py                  # FastAPI app
├── Dockerfile                   # Container definition
├── docker-compose.yml           # Orchestration
└── requirements.txt             # Python dependencies
```

## AI Integration (Safe by Design)

**AI Responsibilities:**
1. OCR engineering drawings
2. Extract dimensions and tolerances
3. Classify feature types (hole, fillet, etc.)
4. Populate parametric JSON schema

**AI Constraints:**
- NEVER generate OCCT geometry directly
- NEVER guess missing critical dimensions
- Output ONLY structured JSON conforming to Pydantic schemas
- Defer to validation layer for geometric checks

## Manufacturing Validation Rules

### Hard Errors (Block Generation)
- Negative dimensions
- Impossible geometry (profile crossing revolution axis)
- Blind holes without depth
- Fillet radius larger than edge length

### Soft Warnings (Proceed with Caution)
- Thin walls < 1.0mm
- Hole depth-to-diameter ratio > 10:1 (deep hole drilling)
- Very large fillets (verify design intent)
- High feature counts (machining time concern)

## Performance Considerations

- **Typical generation time**: 50-500ms for simple parts (< 10 features)
- **Complex parts** (50+ features, fillets): 1-5 seconds
- **Export time**: STEP < 100ms, IGES < 200ms, STL depends on tessellation

## Roadmap

### Phase 1 (Current)
- ✅ Revolve feature
- ✅ Hole feature (through/blind)
- ✅ Fillet/chamfer
- ✅ STEP/IGES export
- ✅ Validation layer

### Phase 2 (Next)
- 🚧 Extrude feature
- 🚧 Slot/keyway features
- 🚧 Taper operations
- 🚧 Multi-part assemblies

### Phase 3 (Future)
- 🚧 ISO metric threads
- 🚧 Feature patterns (linear/circular arrays)
- 🚧 Draft analysis
- 🚧 Mass properties calculation

## Testing Manufacturing Correctness

```bash
# Generate STEP file
curl -X POST http://localhost:8000/api/geometry/generate -d @part.json

# Open in CAD software
# - UG NX: File → Import → STEP
# - SolidWorks: File → Open → STEP
# - Fusion 360: Upload → Import

# Verify:
# ✓ No healing errors
# ✓ Dimensions match specification
# ✓ All features present
# ✓ Clean topology (no gaps/overlaps)
```

## Contributing

When adding new features:

1. **Define Pydantic schema** in `schemas/feature_schema.py`
2. **Implement OCCT builder** in `geometry/features/`
3. **Add validation** in `core/validator.py`
4. **Integrate into engine** in `core/geometry_engine.py`
5. **Test exports** in UG NX/SolidWorks

## License

Open-source (specify license)

## Support

- Documentation: http://localhost:8000/docs
- Health check: http://localhost:8000/health
- API reference: http://localhost:8000/redoc
