# ForgeCadNeo Backend Architecture

## Design Philosophy

**Manufacturing Correctness Over Everything**

This system prioritizes **exact B-Rep geometry** suitable for CNC machining over rendering speed or visual appeal. Every design decision flows from this constraint.

---

## Core Principles

### 1. Geometry Source of Truth: OCCT Only

```
❌ NEVER: Three.js → STL → STEP (mesh-based geometry)
✅ ALWAYS: Parametric Definition → OCCT B-Rep → STEP
```

**Why?**
- Meshes are approximations (faceted surfaces)
- STEP files from meshes fail tolerance checks in CAM software
- B-Rep preserves exact cylinders, cones, fillets (analytical surfaces)

**Enforcement:**
- `geometry/` module exclusively uses pythonOCC
- Three.js (if used) consumes STL exports ONLY for visualization
- No geometry creation logic in frontend code

---

### 2. AI Safety Boundary

```
┌──────────────────────┐
│   AI/LLM Domain      │  ← Structured data generation
├──────────────────────┤
│  Validation Layer    │  ← Hard boundary (fail-fast)
├──────────────────────┤
│  OCCT Geometry Kernel│  ← Deterministic CAD operations
└──────────────────────┘
```

**AI Responsibilities:**
- Extract dimensions from drawings (OCR)
- Classify feature types (hole, fillet, revolve, etc.)
- Generate JSON conforming to Pydantic schemas

**AI Prohibitions:**
- Direct geometry generation (no OCCT API calls)
- Guessing missing critical dimensions
- Approximating tolerances

**Rationale:**
- LLMs are non-deterministic (same input → different outputs)
- Geometry must be reproducible bit-for-bit
- Manufacturing errors from hallucinations are unacceptable

---

### 3. Three-Layer Validation

#### Layer 1: Schema Validation (Pydantic)
```python
class HoleFeature(BaseModel):
    diameter: float = Field(..., gt=0, description="Must be positive")
    depth: Optional[float] = Field(None, gt=0)
```
- Data types, ranges, required fields
- Automatic on JSON deserialization

#### Layer 2: Geometric Feasibility (Pre-Build)
```python
def validate_revolve(feature):
    if profile_crosses_axis():
        raise ValueError("Profile intersects revolution axis")
```
- Mathematical checks before expensive OCCT operations
- Prevents operations that will fail in CAD kernel
- Manufacturing constraint warnings (thin walls, deep holes)

#### Layer 3: Topology Validation (Post-Build)
```python
analyzer = BRepCheck_Analyzer(shape)
if not analyzer.IsValid():
    raise ValueError("Invalid B-Rep topology")
```
- OCCT shape validity (manifold solids, no gaps)
- Ensures exportability to STEP/IGES

**Fail-Fast Contract:**
- Invalid geometry definitions rejected at earliest possible layer
- No partial/corrupted CAD files produced

---

## Data Flow

### Request → Response Pipeline

```
1. JSON Input (Parametric Definition)
   └─> Pydantic deserialization
       └─> Schema validation (Layer 1)

2. Validation Endpoint (Optional Pre-Check)
   └─> Geometric feasibility checks (Layer 2)
       └─> Return errors/warnings WITHOUT building

3. Geometry Generation Endpoint
   └─> Validation (if not pre-checked)
       └─> Feature tree execution
           ├─> Build base features (revolve/extrude)
           ├─> Apply subtractive features (holes/slots)
           ├─> Apply edge features (fillets/chamfers)
           └─> Topology validation (Layer 3)

4. Export Pipeline
   ├─> STEP AP214 (primary manufacturing format)
   ├─> IGES 5.3 (legacy compatibility)
   └─> STL (visualization only, marked as approximate)

5. Response
   └─> File paths + validation results + warnings
```

---

## Module Responsibilities

### `schemas/feature_schema.py`
**Canonical parametric contract**

```python
Feature = Union[
    RevolveFeature,  # Base: axisymmetric turned parts
    ExtrudeFeature,  # Base: prismatic parts
    HoleFeature,     # Subtractive: cylindrical cuts
    FilletFeature,   # Edge: constant-radius blends
    ...
]
```

- Pydantic models with strict validation
- Units locked to millimeters (manufacturing standard)
- No geometry logic (pure data structures)

### `geometry/primitives/base.py`
**Low-level OCCT builders**

```python
def make_cylinder(radius, height, origin, direction) -> TopoDS_Shape:
    """Exact cylindrical B-Rep solid"""
```

- Thin wrappers around OCCT primitives
- No business logic (feature agnostic)
- Returns validated TopoDS_Shape objects

### `geometry/features/`
**High-level feature builders**

```python
def build_revolve(feature: RevolveFeature) -> TopoDS_Shape:
    """
    Revolve 2D profile around axis.
    Primary feature for turned parts (shafts, pins, bushings).
    """
```

- Maps schema features to OCCT operations
- Feature-specific validation
- Handles edge cases (closed vs open profiles, partial revolutions)

### `geometry/operations/`
**B-Rep operations**

```python
def apply_cut(base: TopoDS_Shape, tool: TopoDS_Shape) -> TopoDS_Shape:
    """Boolean subtraction (base - tool)"""
```

- BRepAlgoAPI_Cut, Fuse, Common
- BRepFilletAPI_MakeFillet, MakeChamfer
- Post-operation topology validation

### `core/geometry_engine.py`
**Feature tree executor**

```python
def build_part(part_def: PartDefinition) -> TopoDS_Shape:
    """
    Execute ordered feature list to produce final solid.
    Deterministic: same input → same B-Rep output (bit-exact).
    """
```

- Orchestrates feature application
- Maintains current shape state
- Handles feature dependencies (fillets after base features)

### `core/validator.py`
**Pre-build geometric checks**

```python
def validate_part(part_def: PartDefinition) -> ValidationResult:
    """
    Fail-fast on impossible geometry.
    Returns errors (blocking) + warnings (proceed with caution).
    """
```

- Profile planarity checks
- Hole depth-to-diameter ratios (manufacturability)
- Thin wall detection
- Feature order logic (fillets require existing edges)

### `exporters/`
**Manufacturing file generation**

- **STEP**: ISO 10303-214 (Automotive Design), 1e-6mm precision
- **IGES**: 5.3 with B-Rep solids (entity 186)
- **STL**: Tessellated mesh (preview only, NOT for CNC)

All exporters preserve exact B-Rep topology (no meshing for STEP/IGES).

### `api/geometry.py`
**FastAPI orchestration**

```
POST /api/geometry/validate    → Pre-check (fast, no CAD ops)
POST /api/geometry/generate    → Build + export (expensive)
GET  /api/geometry/health      → OCCT availability check
```

- Thin REST layer (no business logic)
- Delegates to core modules
- Returns file paths + validation metadata

---

## Error Handling Strategy

### Hard Errors (HTTP 400, block operation)
```python
raise ValueError("Hole diameter must be positive")
→ {"success": false, "errors": ["..."]}
```

- Invalid schema (negative dimensions, missing required fields)
- Impossible geometry (profile crosses axis, overlapping features)
- OCCT operation failures (boolean cut fails, fillet too large)

### Soft Warnings (HTTP 200, include metadata)
```python
warnings.append("Thin wall detected (0.8mm) - check machinability")
→ {"success": true, "warnings": ["..."]}
```

- Manufacturability concerns (deep holes, sharp corners)
- Edge cases that may need design review
- Performance implications (high feature counts)

**Philosophy:** Fail loudly on correctness, warn gently on pragmatism.

---

## Performance Characteristics

### Typical Generation Times (M1 Mac, single-threaded)

| Part Complexity | Feature Count | Time |
|----------------|---------------|------|
| Simple shaft   | 2-5 features  | 50-200ms |
| Moderate part  | 10-20 features| 200-500ms |
| Complex part   | 50+ features  | 1-5s |

**Bottlenecks:**
1. **Fillets**: Most expensive operation (requires edge topology analysis)
2. **Boolean cuts**: Scales linearly with number of holes/slots
3. **STEP export**: Constant ~50ms overhead

**Optimization Strategies:**
- Feature tree simplification (merge redundant booleans)
- Parallel feature validation (pre-build)
- Caching for parametric variations (future)

---

## Future Extension Points

### Adding New Features

**Example: Implementing Slot Feature**

1. **Define schema** (`schemas/feature_schema.py`):
```python
class SlotFeature(BaseModel):
    type: Literal["slot"] = "slot"
    start: Point3D
    end: Point3D
    width: float
    depth: float
    rounded_ends: bool = True
```

2. **Build geometry** (`geometry/features/slots.py`):
```python
def build_slot(feature: SlotFeature) -> TopoDS_Shape:
    # Create rectangular profile or rounded-end capsule
    # Extrude to depth
    # Return cutting tool
```

3. **Add validation** (`core/validator.py`):
```python
def _validate_slot(feature, label):
    if feature.width < 0.5:
        errors.append(f"{label}: Slot too narrow for end mills")
```

4. **Integrate engine** (`core/geometry_engine.py`):
```python
elif feature_type == FeatureType.SLOT:
    self._apply_slot(feature)
```

5. **Test exports**: Generate STEP, open in SolidWorks, verify dimensions.

---

## Manufacturing Correctness Checklist

Before marking a feature as "production-ready":

- [ ] STEP file opens without healing errors in UG NX
- [ ] STEP file opens without healing errors in SolidWorks
- [ ] Dimensions match parametric input (within 1e-6mm)
- [ ] Boolean operations preserve manifold topology
- [ ] No gaps or overlaps in B-Rep structure
- [ ] Fillets/chamfers produce analytical surfaces (not tessellated)
- [ ] Exported file passes STEP validation (STEPtools or similar)

---

## Technology Constraints

### Why pythonOCC over Other CAD Kernels?

| Kernel | License | Python Bindings | Maturity | STEP Export |
|--------|---------|-----------------|----------|-------------|
| **OCCT** | LGPL | ✅ pythonOCC | 30+ years | ✅ ISO 10303 |
| FreeCAD | LGPL | ⚠️ Coupled to GUI | 15 years | ✅ Via OCCT |
| OpenSCAD | GPL | ❌ Script-only | 10 years | ⚠️ CSG-based |
| Manifold | Apache | ⚠️ New | 2 years | ❌ Mesh-only |

**Decision:** OCCT via pythonOCC for production-grade B-Rep + STEP compliance.

### Why FastAPI over Flask/Django?

- **Type safety**: Automatic Pydantic validation
- **OpenAPI docs**: Auto-generated Swagger UI
- **Async support**: Future-proof for parallel feature builds
- **Modern**: Active development, Python 3.11+ first-class

---

## Docker Architecture

```dockerfile
FROM continuumio/miniconda3
# OCCT requires complex dependencies (OpenGL, FreeType, Tcl/Tk)
# Conda manages these better than pip

RUN conda install -c conda-forge pythonocc-core=7.7.2
# Pre-built binary wheels (avoids 2-hour C++ compilation)

CMD uvicorn app.main:app
```

**Why Conda?**
- pythonOCC has 50+ C++ dependencies
- Conda provides pre-compiled binaries
- pip install fails on Apple Silicon (ARM) without Rosetta

---

## Security Considerations

### Input Validation
- Pydantic enforces schema (prevents injection)
- Dimension ranges checked (no billion-meter cylinders)
- File path sanitization (exports to controlled temp directory)

### Denial of Service
- Feature count limits (future: max 1000 features per part)
- OCCT operation timeouts (future: kill runaway fillets)
- Rate limiting on generation endpoint (future: 10 req/min per IP)

### Data Privacy
- No persistent storage (stateless API)
- Exports written to temp directory (OS cleanup)
- No telemetry or logging of parametric definitions

---

## Testing Strategy

### Unit Tests
```python
def test_revolve_cylindrical_shaft():
    feature = RevolveFeature(...)
    shape = build_revolve(feature)
    assert validate_shape(shape)[0]  # Topology valid
    assert shape_volume(shape) == pytest.approx(expected_volume)
```

### Integration Tests
```python
def test_shaft_with_holes_export():
    part_def = PartDefinition(...)
    response = client.post("/api/geometry/generate", json=...)
    assert response.status_code == 200
    assert Path(response.json["files"]["step"]).exists()
```

### Manufacturing Tests
```python
def test_step_file_validity():
    # Use STEPtools or similar validator
    result = subprocess.run(["steptools", "validate", "output.step"])
    assert result.returncode == 0
```

**Future:** Automated STEP import into SolidWorks via COM API (Windows only).

---

## Glossary

- **B-Rep**: Boundary Representation (exact surface topology)
- **OCCT**: Open CASCADE Technology (CAD kernel)
- **STEP**: Standard for the Exchange of Product model data (ISO 10303)
- **AP214**: STEP Application Protocol for automotive design
- **IGES**: Initial Graphics Exchange Specification (legacy CAD format)
- **TopoDS_Shape**: OCCT's fundamental geometry object
- **Tessellation**: Converting exact surfaces to triangular mesh (lossy)
- **Manifold**: Solid with well-defined inside/outside (no gaps, no self-intersections)

---

**Last Updated:** 2024-01-15
**Architecture Version:** 1.0.0
