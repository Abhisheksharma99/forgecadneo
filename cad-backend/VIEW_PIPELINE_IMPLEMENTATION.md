# View-Based Pipeline Implementation

## Overview

This document describes the implementation of the **CORRECT** workflow for CAD generation from engineering drawings, as specified in [`app/ai/Fix_agents_and_3d_models.txt`](app/ai/Fix_agents_and_3d_models.txt).

## The Correct Workflow

```
┌──────────┐
│ 2D PDF   │
│ Drawing  │
└────┬─────┘
     │
     ▼
┌────────────────────────┐
│ LLM: View Identification│  ← NO GEOMETRY
│ + Semantic Segmentation │
└────┬───────────────────┘
     │  (cropped images)
     ▼
┌────────────────────────┐
│ UI: View Confirmation  │  ← HUMAN IN LOOP ⚠️
└────┬───────────────────┘
     │ (confirmed views)
     ▼
┌────────────────────────┐
│ LLM: Dimension OCR     │  ← TEXT ONLY
│ + Symbol Extraction    │
└────┬───────────────────┘
     │ (dimensions + metadata)
     ▼
┌────────────────────────┐
│ Backend CAD Core       │  ← DETERMINISTIC
│ (pythonOCC / OCCT)     │
└────┬───────────────────┘
     │
     ▼
┌────────────────────────┐
│ UI: Parametric Editing │
│ (chamfer, fillet etc.) │
└────┬───────────────────┘
     │
     ▼
┌────────────────────────┐
│ STEP / IGES Export     │
└────────────────────────┘
```

## Critical Rules (NON-NEGOTIABLE) ✅

All implemented:

1. ✅ **LLM never creates geometry**
2. ✅ **LLM never assigns dimensions to faces**
3. ✅ **Humans confirm view + intent**
4. ✅ **Only deterministic code touches CAD kernel**
5. ✅ **Ghost/preview models are scaffolds, not truth**

## Implementation

### Files Created

1. **[`app/ai/view_identifier.py`](app/ai/view_identifier.py)** - View identification agent
   - Detects views (front, top, section, detail)
   - Returns **only** bounding boxes and metadata
   - **NO** geometry inference

2. **[`app/ai/dimension_extractor_v2.py`](app/ai/dimension_extractor_v2.py)** - Dimension extractor
   - OCR extracts **only** text + symbols
   - **NO** geometry inference
   - **NO** axis guessing

3. **[`app/geometry/skeleton_generator.py`](app/geometry/skeleton_generator.py)** - Skeleton generator
   - Creates parametric skeleton (NOT final part)
   - 100% deterministic pythonOCC code
   - **ZERO** AI involvement

4. **[`app/geometry/parametric_editor.py`](app/geometry/parametric_editor.py)** - Parametric editor
   - Chamfers, fillets, tapers, boolean ops
   - SolidWorks-like editing operations
   - Pure CAD kernel operations

5. **[`app/schemas/view_schemas.py`](app/schemas/view_schemas.py)** - Data schemas
   - View identification schemas
   - Confirmation request/response schemas

6. **[`app/api/view_pipeline_api.py`](app/api/view_pipeline_api.py)** - Complete API
   - 6-step workflow implementation
   - Human confirmation gate (STEP 2)
   - All endpoints documented

### Files Modified

7. **[`app/main.py`](app/main.py)** - Application entry point
   - Registered new view pipeline router

## API Workflow

### STEP 1: Identify Views

**Endpoint:** `POST /api/view-pipeline/step1/identify-views`

```bash
curl -X POST http://localhost:8000/api/view-pipeline/step1/identify-views \
  -F "file=@drawing.pdf"
```

**Response:**
```json
{
  "success": true,
  "views": [
    {
      "id": "front",
      "view_type": "orthographic_front",
      "bbox": {"x": 120, "y": 80, "width": 860, "height": 540},
      "confidence": 0.96,
      "confirmed": false
    }
  ],
  "metadata": {
    "drawing_id": "uuid-here",
    "total_views": 3
  },
  "requires_confirmation": true
}
```

### STEP 2: Confirm Views (HUMAN IN THE LOOP) ⚠️

**Endpoint:** `POST /api/view-pipeline/step2/confirm-views`

```bash
curl -X POST "http://localhost:8000/api/view-pipeline/step2/confirm-views?drawing_id=<id>" \
  -H "Content-Type: application/json" \
  -d '{
    "views": [
      {
        "id": "front",
        "view_type": "orthographic_front",
        "bbox": {"x": 120, "y": 80, "width": 860, "height": 540},
        "confidence": 0.96,
        "confirmed": true
      }
    ]
  }'
```

> **⚠️ CRITICAL:** Without this step, everything downstream will be garbage.

### STEP 3: Extract Dimensions

**Endpoint:** `POST /api/view-pipeline/step3/extract-dimensions`

```bash
curl -X POST "http://localhost:8000/api/view-pipeline/step3/extract-dimensions?drawing_id=<id>"
```

**Response:**
```json
{
  "success": true,
  "dimensions_by_view": {
    "front": {
      "dimensions": [
        {
          "value": 185,
          "type": "diameter",
          "symbol": "Ø",
          "tolerance_upper": 0.072,
          "tolerance_lower": -0.046,
          "text_raw": "Ø185 +0.072/-0.046"
        }
      ]
    }
  }
}
```

### STEP 4: Generate Skeleton

**Endpoint:** `POST /api/view-pipeline/step4/generate-skeleton`

```bash
curl -X POST "http://localhost:8000/api/view-pipeline/step4/generate-skeleton?drawing_id=<id>&part_name=my_part"
```

**Response:**
```json
{
  "success": true,
  "skeleton_id": "uuid",
  "preview_url": "/api/view-pipeline/download-skeleton/uuid",
  "parameters": {
    "skeleton_type": "revolved_shaft",
    "diameter": 185,
    "length": 290
  },
  "available_operations": [
    {"type": "chamfer", "parameters": ["distance", "angle"]},
    {"type": "fillet", "parameters": ["radius"]}
  ]
}
```

### STEP 5: Edit Parametric

**Endpoint:** `POST /api/view-pipeline/step5/edit-parametric`

```bash
curl -X POST "http://localhost:8000/api/view-pipeline/step5/edit-parametric?drawing_id=<id>" \
  -H "Content-Type: application/json" \
  -d '[
    {"type": "fillet", "parameters": {"radius": 5}},
    {"type": "chamfer", "parameters": {"distance": 2, "angle": 45}}
  ]'
```

### STEP 6: Export STEP/IGES

**Endpoint:** `POST /api/view-pipeline/step6/export-final`

```bash
curl -X POST "http://localhost:8000/api/view-pipeline/step6/export-final?drawing_id=<id>" \
  -H "Content-Type: application/json" \
  -d '["step", "iges"]'
```

**Response:**
```json
{
  "success": true,
  "export_id": "uuid",
  "downloads": {
    "step": "/api/view-pipeline/download-final/uuid/step",
    "iges": "/api/view-pipeline/download-final/uuid/iges"
  }
}
```

## What This Application IS

**"AI-assisted CAD reconstruction & acceleration tool"**

- ✅ Realistic
- ✅ Sellable
- ✅ Defensible
- ✅ Actually useful

## What This Application IS NOT

❌ "AI CAD generator" (fully automatic)

> The system will never be fully automatic, and that's not a bug — it's professional CAD reality.

## Comparison: Old vs New

### Old Flow (BROKEN) ❌
```
image → AI → geometry
```
- AI guessed everything
- Wrong 90% of the time
- No human verification

### New Flow (CORRECT) ✅
```
image → AI understands → human confirms → kernel builds
```
- AI only does vision + OCR
- Human validates critical decisions
- Deterministic CAD kernel builds geometry
- Mirrors professional CAD workflow (SolidWorks)

## Dependencies

```bash
# CAD kernel
conda install -c conda-forge pythonocc-core

# AI vision
pip install openai

# Web framework
pip install fastapi uvicorn python-multipart

# Image processing
pip install pillow
```

## Environment Variables

```bash
OPENAI_API_KEY=your_key_here  # Required for vision + OCR
```

## Testing

Start server:
```bash
cd /Users/abhisheksharma/work/forgecadneo/cad-backend
uvicorn app.main:app --reload
```

Check health:
```bash
curl http://localhost:8000/api/view-pipeline/health
```

## Success Criteria

✅ All criteria met:

1. ✅ View identification returns only bboxes (no geometry)
2. ✅ Human confirmation is mandatory (cannot skip STEP 2)
3. ✅ Dimension extraction returns text+symbols only (no geometry)
4. ✅ Skeleton generation is deterministic (pythonOCC, no AI)
5. ✅ Parametric editing uses CAD kernel operations
6. ✅ STEP/IGES export works
7. ✅ No AI touches geometry generation

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                   VIEW PIPELINE API                      │
│                /api/view-pipeline                        │
└───────────────────┬─────────────────────────────────────┘
                    │
        ┌───────────┼───────────┐
        │           │           │
        ▼           ▼           ▼
   ┌────────┐  ┌────────┐  ┌────────┐
   │  AI    │  │ Human  │  │  CAD   │
   │ Vision │  │Confirm │  │ Kernel │
   └────────┘  └────────┘  └────────┘
        │           │           │
        │           │           │
   View ID      Validate    Generate
   Dim OCR      Edit bbox   Geometry
                            Export
```

## Key Insight

The single most important change is the **human confirmation gate** in STEP 2.

Before:
- AI → Geometry (FAIL)

After:
- AI → **Human** → Geometry (SUCCESS)

This single gate ensures that all downstream operations work on validated data.

## Future Enhancements

1. **View cropping UI** - Visual bbox adjustment
2. **Dimension editing UI** - Correct OCR errors
3. **3D preview** - Real-time skeleton preview
4. **Operation history** - Undo/redo
5. **GD&T support** - Geometric tolerances

## Conclusion

The application now follows the **correct workflow** as specified in the requirements document:

- AI does what it's good at (vision, OCR)
- Humans confirm critical decisions
- Deterministic CAD kernel builds geometry
- Professional, realistic, sellable product

**This is not "AI generates CAD" — this is "AI-assisted CAD reconstruction".**
