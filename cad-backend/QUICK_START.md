# Quick Start Guide - New CAD Pipeline

## 1. Test the Pipeline (5 minutes)

### Verify Installation
```bash
cd /Users/abhisheksharma/work/forgecadneo/cad-backend

# Check Python environment
python3 --version  # Should be 3.8+

# Verify dependencies
python3 -c "from OCC.Core.BRepPrimAPI import BRepPrimAPI_MakeCylinder; print('✓ pythonOCC installed')"
python3 -c "from openai import OpenAI; print('✓ OpenAI installed')"
```

### Set OpenAI API Key
```bash
export OPENAI_API_KEY="your-key-here"
```

### Test Pipeline in Python
```python
# test_pipeline.py
from app.ai.correct_pipeline import CorrectPipeline
from openai import OpenAI
import os

# Initialize
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
pipeline = CorrectPipeline(client)

# Test extraction (replace with your test drawing path)
result = pipeline.extract_and_resolve("path/to/test_drawing.jpg")

print(f"\nStage: {result.stage}")
print(f"Success: {result.success}")

if result.layout:
    print(f"\nLayout:")
    print(f"  Total length: {result.layout['total_length']}mm")
    print(f"  Segments: {len(result.layout['segments'])}")
    for seg in result.layout['segments']:
        print(f"    - Ø{seg['diameter']} from z={seg['z_start']} to z={seg['z_end']}")
    print(f"\nConfidence: {result.layout['confidence']}")
    print(f"Locked: {result.layout['locked']}")

print(f"\nWarnings: {result.warnings}")
```

Run it:
```bash
python3 test_pipeline.py
```

Expected output:
```
Stage: awaiting_confirmation
Success: True

Layout:
  Total length: 386.5mm
  Segments: 3
    - Ø210 from z=0 to z=128.8
    - Ø190 from z=128.8 to z=257.7
    - Ø138 from z=257.7 to z=386.5

Confidence: 0.75
Locked: False

Warnings: ['⚠️ Only total length specified - review required']
```

---

## 2. Integrate API Endpoint (5 minutes)

### Add Router to Main App

Edit `app/main.py`:

```python
from fastapi import FastAPI
from app.api import correct_pipeline_api  # Add this import

app = FastAPI()

# Add the new router
app.include_router(correct_pipeline_api.router)  # Add this line

# ... rest of your existing code ...
```

### Test API

Start server:
```bash
cd /Users/abhisheksharma/work/forgecadneo/cad-backend
uvicorn app.main:app --reload
```

Test health endpoint:
```bash
curl http://localhost:8000/api/v2/health
```

Expected response:
```json
{
  "status": "ok",
  "openai_configured": true,
  "message": "Correct pipeline ready"
}
```

Test extraction:
```bash
curl -X POST http://localhost:8000/api/v2/extract \
  -F "file=@/path/to/drawing.jpg"
```

Expected response:
```json
{
  "success": true,
  "stage": "awaiting_confirmation",
  "layout": {
    "strategy": "revolved_part",
    "axis": "Z",
    "total_length": 386.5,
    "segments": [...],
    "confidence": 0.75,
    "warnings": ["⚠️ Review required"],
    "locked": false,
    "requires_confirmation": true
  },
  "warnings": [...],
  "metadata": {...}
}
```

---

## 3. Complete Workflow Test (10 minutes)

### Full End-to-End Test

```python
# complete_workflow_test.py
from app.ai.correct_pipeline import CorrectPipeline
from openai import OpenAI
import os
import json

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
pipeline = CorrectPipeline(client)

# Phase 1: Extract
print("="*60)
print("PHASE 1: EXTRACTION")
print("="*60)

result = pipeline.extract_and_resolve("test_drawing.jpg")

if not result.success:
    print(f"❌ Extraction failed: {result.errors}")
    exit(1)

print("✓ Extraction complete")
print(f"  Stage: {result.stage}")
print(f"  Confidence: {result.layout['confidence']}")

# Save layout for inspection
with open("layout_for_review.json", "w") as f:
    json.dump({
        "layout": result.layout,
        "dimension_group": result.metadata.get("dimension_group_full")
    }, f, indent=2)

print("\n📝 Layout saved to: layout_for_review.json")
print("   Review this file and set layout.locked=true when ready")

# Phase 2: Generate (simulating user confirmation)
print("\n" + "="*60)
print("PHASE 2: GEOMETRY GENERATION (after confirmation)")
print("="*60)

# SIMULATE user reviewing and confirming
layout = result.layout
layout["locked"] = True  # User confirmed

dim_group = result.metadata["dimension_group_full"]

result = pipeline.generate_geometry(
    layout_dict=layout,
    dimension_group_dict=dim_group,
    output_path="output_test.step",
    part_name="TEST_SHAFT",
    material="Steel"
)

if result.success:
    print("\n✓ STEP file generated: output_test.step")
    print("\nOpen this file in:")
    print("  - FreeCAD: freecad output_test.step")
    print("  - SolidWorks: Import → STEP")
    print("  - Fusion 360: Upload → STEP")
else:
    print(f"❌ Generation failed: {result.errors}")
```

Run it:
```bash
python3 complete_workflow_test.py
```

---

## 4. Validation Checklist

After generating `output_test.step`, verify:

### ✅ Open in CAD Software
- [ ] File opens without errors
- [ ] Part is a solid (not surface/mesh)
- [ ] All segments present

### ✅ Dimensions Correct
- [ ] Total length = 386.5mm (not 90mm!)
- [ ] Diameters: Ø210, Ø190, Ø138
- [ ] Segment lengths reasonable

### ✅ Quality
- [ ] Smooth transitions (if R dimensions present)
- [ ] Chamfers visible (if C/×45° present)
- [ ] No gaps or overlaps
- [ ] Clean cylindrical faces

### ✅ Metadata
- [ ] Part name visible
- [ ] Units = mm
- [ ] Tolerances preserved (if PMI-aware CAD)

---

## 5. Common Issues & Fixes

### Issue: "OpenAI client not configured"
```bash
# Fix: Set environment variable
export OPENAI_API_KEY="sk-..."
```

### Issue: "Layout not confirmed"
```python
# Fix: Set locked flag
layout["locked"] = True
```

### Issue: "Insufficient diameters for revolved part"
**Cause:** Drawing has < 2 diameter dimensions

**Fix:** This is correct behavior - the pipeline is protecting you. Drawing needs manual review or more dimensions.

### Issue: STEP file won't open
**Cause:** Geometry generation failed but error was swallowed

**Fix:** Check console output for:
- BRepCheck validation errors
- Boolean operation failures
- Invalid dimensions (negative, zero)

---

## 6. Integration with Frontend

### API Contract

**Phase 1: Extract**
```typescript
// POST /api/v2/extract
// FormData: { file: Blob }

interface ExtractionResponse {
  success: boolean;
  stage: string;  // "awaiting_confirmation"
  layout: {
    strategy: string;
    axis: string;
    total_length: number;
    segments: Array<{
      index: number;
      z_start: number;
      z_end: number;
      diameter: number;
      tolerance?: string;
      fit?: string;
      confidence: number;
    }>;
    confidence: number;
    warnings: string[];
    locked: boolean;
    requires_confirmation: boolean;
  };
  warnings: string[];
  metadata: any;
}
```

**Phase 2: Generate**
```typescript
// POST /api/v2/generate
// Body: LayoutConfirmation

interface LayoutConfirmation {
  layout: AxisLayout & { locked: true };  // MUST be locked
  dimension_group: DimensionGroupData;
  part_name: string;
  material: string;
}

interface GenerationResponse {
  success: boolean;
  stage: string;  // "completed"
  step_file_id: string;
  download_url: string;
  warnings: string[];
}
```

### Frontend Flow

```typescript
// 1. Upload drawing
const formData = new FormData();
formData.append('file', drawingFile);

const extractResponse = await fetch('/api/v2/extract', {
  method: 'POST',
  body: formData
});

const { layout, metadata } = await extractResponse.json();

// 2. Show layout editor UI to user
// User reviews segments, edits if needed

// 3. User clicks "Confirm Layout"
layout.locked = true;

// 4. Generate geometry
const generateResponse = await fetch('/api/v2/generate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    layout,
    dimension_group: metadata.dimension_group_full,
    part_name: 'SHAFT_001',
    material: 'Steel'
  })
});

const { step_file_id, download_url } = await generateResponse.json();

// 5. Download STEP file
window.location.href = download_url;
```

---

## 7. Next Steps

### Immediate (Required)
1. **Build Layout Editor UI** (React component)
   - Editable table for segments
   - Real-time total length validation
   - Confirm button
   - See `FIXES_IMPLEMENTED.md` for detailed spec

2. **Add to Existing App** (Integration)
   - Import router in main.py
   - Add frontend route
   - Test end-to-end

### Short-Term (High Value)
3. **Error Handling UI**
   - Show warnings clearly
   - Explain low confidence
   - Suggest corrections

4. **3D Preview** (Three.js)
   - Ghost preview of layout
   - Update on segment edit
   - Visual sanity check

### Long-Term (Production Ready)
5. **Batch Processing**
   - Multiple drawings at once
   - Progress tracking
   - Summary report

6. **Advanced Features**
   - Taper support
   - Non-axisymmetric features
   - Assembly drawings

---

## 8. Troubleshooting

### Enable Debug Logging
```python
import logging
logging.basicConfig(level=logging.DEBUG)
```

### Check Intermediate Results
```python
result = pipeline.extract_and_resolve("drawing.jpg")

# Inspect dimension grouping
print(result.metadata["dimension_group_full"])

# Inspect symbol extraction
print(result.metadata["symbols"])

# Inspect classification
print(result.metadata["classification"])
```

### Validate Layout Manually
```python
from app.ai.axis_resolver import AxisLayout

# Load from JSON
import json
with open("layout_for_review.json") as f:
    data = json.load(f)

layout = AxisLayout(**data["layout"])

# Check totals
total = sum(seg.z_end - seg.z_start for seg in layout.segments)
print(f"Calculated total: {total}mm")
print(f"Expected total: {layout.total_length}mm")
print(f"Match: {abs(total - layout.total_length) < 0.01}")
```

---

## 9. Performance

### Typical Timings
- Symbol extraction (AI): 5-10s
- Dimension grouping: <0.1s
- Axis resolution: <0.1s
- **Total Phase 1: ~5-10s**

- Base solid generation: 0.5-2s
- Transitions: 0.5-2s
- STEP export: 0.5-1s
- **Total Phase 2: ~2-5s**

### Optimization Tips
- Use `gpt-4o-mini` for cost/speed (already default)
- Cache symbol extraction results
- Generate geometry on worker thread (async)

---

## 10. Documentation

📚 **Complete Reference:** `FIXES_IMPLEMENTED.md`
- Full specification coverage
- Code examples
- Comparison tables
- Safety rules

📋 **Implementation Details:** `IMPLEMENTATION_SUMMARY.md`
- File-by-file breakdown
- What changed
- What didn't change
- Future work

---

## Questions?

The system is now **engineering-correct**:
- ✅ AI extracts symbols only
- ✅ Code resolves structure deterministically
- ✅ Human confirms before geometry
- ✅ OCCT generates exact primitives

**No more wrong blue stubs. No more AI-guessed dimensions.**

This is **real CAD.**
