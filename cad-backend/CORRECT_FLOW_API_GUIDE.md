# Correct Flow API Guide

## Overview

This is the **ONLY CORRECT** way to implement AI-assisted CAD reconstruction, as specified in `Fix_agents_and_3d_models.txt`.

**Base URL:** `/api/correct-flow`

## The 7-Step Workflow

```
PDF → STEP 1 (View ID) → STEP 2 (Confirm) → STEP 3 (OCR) →
STEP 4 (Interpret) → STEP 5 (Skeleton) → STEP 6 (Edit) → STEP 7 (Export)
```

---

## STEP 1: View Identification

**Endpoint:** `POST /api/correct-flow/step1/identify-views`

**What it does:**
- LLM analyzes drawing
- Returns **ONLY**: bounding boxes, view types, confidence
- **NO geometry**, **NO dimensions**

**Request:**
```bash
curl -X POST http://localhost:8000/api/correct-flow/step1/identify-views \
  -F "file=@drawing.pdf"
```

**Response:**
```json
{
  "success": true,
  "session_id": "abc-123-def",
  "views": [
    {
      "id": "front",
      "type": "orthographic",
      "bbox": [120, 80, 980, 620],
      "confidence": 0.96,
      "label": null,
      "confirmed": false
    },
    {
      "id": "section_a",
      "type": "section",
      "bbox": [1050, 200, 1550, 680],
      "confidence": 0.93,
      "label": "SECTION A-A",
      "confirmed": false
    }
  ],
  "next_step": "/api/correct-flow/step2/cropped-view/abc-123-def/{view_id}"
}
```

---

## STEP 2: Human Confirmation (CRITICAL GATE)

### STEP 2a: Get Cropped Views

**Endpoint:** `GET /api/correct-flow/step2/cropped-view/{session_id}/{view_id}`

**What it does:**
- Returns cropped image of specific view
- User reviews in UI

**Request:**
```bash
curl http://localhost:8000/api/correct-flow/step2/cropped-view/abc-123-def/front \
  --output front_view.png
```

**Response:** PNG image file

### STEP 2b: Confirm Views

**Endpoint:** `POST /api/correct-flow/step2/confirm-views`

**What it does:**
- User confirms all views
- Can rename views
- Can adjust bboxes
- **CANNOT SKIP** - this is the critical gate

⚠️ **WITHOUT THIS STEP, EVERYTHING DOWNSTREAM WILL BE GARBAGE**

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step2/confirm-views?session_id=abc-123-def" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "id": "front",
      "type": "orthographic",
      "bbox": [120, 80, 980, 620],
      "confirmed": true
    },
    {
      "id": "section_a",
      "type": "section",
      "bbox": [1050, 200, 1550, 680],
      "confirmed": true
    }
  ]'
```

**Response:**
```json
{
  "success": true,
  "confirmed_count": 2,
  "ready_for_step3": true,
  "next_step": "/api/correct-flow/step3/extract-dimensions?session_id=abc-123-def"
}
```

---

## STEP 3: Dimension OCR

**Endpoint:** `POST /api/correct-flow/step3/extract-dimensions`

**What it does:**
- Runs OCR **per confirmed view** (not full sheet!)
- Extracts **ONLY text + symbols**
- **NO geometry inference**
- **NO axis guessing**

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step3/extract-dimensions?session_id=abc-123-def"
```

**Response:**
```json
{
  "success": true,
  "dimensions_by_view": {
    "front": {
      "dimensions": [
        {
          "type": "diameter",
          "value": 185,
          "symbol": "Ø",
          "tolerance_upper": 0.072,
          "tolerance_lower": -0.046,
          "text_raw": "Ø185 +0.072/-0.046",
          "confidence": 0.95
        },
        {
          "type": "radius",
          "value": 130,
          "symbol": "R",
          "text_raw": "R130",
          "confidence": 0.92
        },
        {
          "type": "linear",
          "value": 290,
          "text_raw": "290",
          "confidence": 0.88
        }
      ],
      "symbols": [],
      "notes": ["MATERIAL: EN-19"]
    }
  },
  "warnings": [],
  "total_dimensions": 3,
  "next_step": "/api/correct-flow/step4/interpret-dimensions?session_id=abc-123-def"
}
```

---

## STEP 4: Backend CAD Core (DETERMINISTIC)

**Endpoint:** `POST /api/correct-flow/step4/interpret-dimensions`

**What it does:**
- Uses **PURE RULE-BASED LOGIC**
- **NO AI**
- **NO guessing**
- If ambiguous → error (ask human)

**At this point:**
- ✅ LLMs are DONE
- ✅ Vision is DONE
- ✅ Guessing is DONE

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step4/interpret-dimensions?session_id=abc-123-def"
```

**Response:**
```json
{
  "success": true,
  "part_type": "revolved_shaft",
  "parameters": {
    "outer_diameter": 185,
    "bore_diameter": null,
    "overall_length": 290,
    "segment_lengths": [],
    "fillet_radii": [130],
    "chamfers": [],
    "threads": []
  },
  "confidence": 0.95,
  "warnings": [],
  "ready_for_skeleton": true,
  "next_step": "/api/correct-flow/step5/generate-skeleton?session_id=abc-123-def"
}
```

---

## STEP 5: Generate Parametric Skeleton

**Endpoint:** `POST /api/correct-flow/step5/generate-skeleton`

**What it creates:**
- Base cylinder OR base block
- Primary bore (if applicable)
- Symmetry planes
- Reference faces

**What it DOES NOT create:**
- ❌ Chamfers
- ❌ Fillets
- ❌ Details
- ❌ Finished features

This is like **SolidWorks initial sketch** - a scaffold for editing.

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step5/generate-skeleton?session_id=abc-123-def"
```

**Response:**
```json
{
  "success": true,
  "skeleton_id": "skel-456-ghi",
  "preview_url": "/api/correct-flow/download/skeleton/skel-456-ghi",
  "parameters": {
    "skeleton_type": "revolved_shaft",
    "outer_diameter": 185,
    "overall_length": 290,
    "bore_diameter": null
  },
  "available_operations": [
    {"type": "chamfer", "parameters": ["distance", "angle", "edge_indices"]},
    {"type": "fillet", "parameters": ["radius", "edge_indices"]},
    {"type": "taper", "parameters": ["angle", "length"]},
    {"type": "boolean_cut", "parameters": ["tool_shape"]}
  ],
  "message": "Skeleton generated. This is NOT the finished part - proceed to STEP 6 to add features.",
  "next_step": "/api/correct-flow/step6/edit"
}
```

---

## STEP 6: Parametric Editing

**Endpoint:** `POST /api/correct-flow/step6/edit`

**What it does:**
- User adds chamfers, fillets, tapers
- Boolean operations (cut/fuse)
- Maintains topology
- **Pure pythonOCC work - NO AI**

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step6/edit?session_id=abc-123-def" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "type": "fillet",
      "radius": 5,
      "edge_indices": [0, 1, 2, 3]
    },
    {
      "type": "chamfer",
      "distance": 2,
      "angle": 45,
      "edge_indices": [4, 5]
    }
  ]'
```

**Response:**
```json
{
  "success": true,
  "edited_id": "edit-789-jkl",
  "operations_applied": 2,
  "preview_url": "/api/correct-flow/download/edited/edit-789-jkl",
  "next_step": "/api/correct-flow/step7/export?session_id=abc-123-def"
}
```

---

## STEP 7: Export STEP/IGES + Preview

**Endpoint:** `POST /api/correct-flow/step7/export`

**What it does:**
- Exports to industry-standard formats
- Generates preview
- OCCT industrial-grade export

**Request:**
```bash
curl -X POST "http://localhost:8000/api/correct-flow/step7/export?session_id=abc-123-def" \
  -H "Content-Type: application/json" \
  -d '["step", "iges", "stl"]'
```

**Response:**
```json
{
  "success": true,
  "export_id": "exp-012-mno",
  "downloads": {
    "step": "/api/correct-flow/download/final/exp-012-mno/step",
    "iges": "/api/correct-flow/download/final/exp-012-mno/iges",
    "stl": "/api/correct-flow/download/final/exp-012-mno/stl"
  },
  "message": "Export complete. Your AI-assisted CAD reconstruction is done."
}
```

---

## Download Endpoints

### Download Skeleton
```bash
GET /api/correct-flow/download/skeleton/{skeleton_id}
```

### Download Edited Model
```bash
GET /api/correct-flow/download/edited/{edited_id}
```

### Download Final Export
```bash
GET /api/correct-flow/download/final/{export_id}/{format}
```

---

## Status & Health

### Get Session Status
```bash
curl http://localhost:8000/api/correct-flow/status/abc-123-def
```

**Response:**
```json
{
  "session_id": "abc-123-def",
  "current_step": 5,
  "created_at": "2025-01-16T10:30:00",
  "steps_completed": {
    "step1_views_identified": true,
    "step2_views_confirmed": true,
    "step3_dimensions_extracted": true,
    "step4_dimensions_interpreted": true,
    "step5_skeleton_generated": true,
    "step6_edited": false,
    "step7_exported": false
  },
  "next_step": "step6"
}
```

### Health Check
```bash
curl http://localhost:8000/api/correct-flow/health
```

**Response:**
```json
{
  "status": "operational",
  "workflow": "7-step AI-assisted CAD reconstruction",
  "rules": [
    "LLM never creates geometry",
    "LLM never assigns dimensions to faces",
    "Humans confirm view + intent (STEP 2 mandatory)",
    "Only deterministic code touches CAD kernel",
    "Skeleton is NOT finished part"
  ],
  "active_sessions": 3
}
```

---

## Complete Example

```bash
# STEP 1: Upload drawing
SESSION=$(curl -X POST http://localhost:8000/api/correct-flow/step1/identify-views \
  -F "file=@shaft_drawing.pdf" | jq -r '.session_id')

# STEP 2a: Review views
curl http://localhost:8000/api/correct-flow/step2/cropped-view/$SESSION/front \
  --output front.png

# STEP 2b: Confirm views
curl -X POST "http://localhost:8000/api/correct-flow/step2/confirm-views?session_id=$SESSION" \
  -H "Content-Type: application/json" \
  -d '[{"id":"front","type":"orthographic","bbox":[120,80,980,620],"confirmed":true}]'

# STEP 3: Extract dimensions
curl -X POST "http://localhost:8000/api/correct-flow/step3/extract-dimensions?session_id=$SESSION"

# STEP 4: Interpret dimensions (deterministic)
curl -X POST "http://localhost:8000/api/correct-flow/step4/interpret-dimensions?session_id=$SESSION"

# STEP 5: Generate skeleton
SKEL=$(curl -X POST "http://localhost:8000/api/correct-flow/step5/generate-skeleton?session_id=$SESSION" \
  | jq -r '.skeleton_id')

# STEP 6: Add features
curl -X POST "http://localhost:8000/api/correct-flow/step6/edit?session_id=$SESSION" \
  -H "Content-Type: application/json" \
  -d '[{"type":"fillet","radius":5}]'

# STEP 7: Export
EXPORT=$(curl -X POST "http://localhost:8000/api/correct-flow/step7/export?session_id=$SESSION" \
  -d '["step"]' | jq -r '.export_id')

# Download STEP file
curl "http://localhost:8000/api/correct-flow/download/final/$EXPORT/step" \
  --output final_part.step
```

---

## Error Handling

### View Confirmation Not Done
```json
{
  "detail": "Must complete STEP 2 (confirm views) first"
}
```

### Views Not Confirmed
```json
{
  "detail": "Views not confirmed: front, top. ALL views must be confirmed before proceeding."
}
```

### Ambiguous Dimensions
```json
{
  "detail": "Cannot determine part type from dimensions. No diameters and insufficient linear dimensions found."
}
```

---

## Critical Rules (Enforced by API)

1. ✅ **STEP 2 is mandatory** - API blocks STEP 3 if not confirmed
2. ✅ **NO AI after STEP 3** - STEP 4-7 are pure CAD kernel
3. ✅ **Skeleton is NOT final** - message explicitly states this
4. ✅ **Sequential workflow** - cannot skip steps

---

## What Makes This Different from Old APIs

| Feature | Old APIs (`/api/v2`, `/api/unified`) | New API (`/api/correct-flow`) |
|---------|--------------------------------------|-------------------------------|
| Human confirmation | ❌ Optional or skipped | ✅ Mandatory (STEP 2) |
| View cropping | ❌ OCR on full sheet | ✅ OCR per confirmed view |
| Geometry generation | ❌ AI tries to create | ✅ Deterministic rules only |
| Error handling | ❌ Crashes on ambiguity | ✅ Asks human input |
| Part types | ❌ Forces revolve logic | ✅ Adapts (revolve/block/plate) |

---

## Success Criteria

After running all 7 steps, you should have:

✅ Confirmed views (human validated)
✅ Extracted dimensions (OCR per view)
✅ Interpreted parameters (deterministic)
✅ Generated skeleton (base geometry)
✅ Applied edits (user-controlled)
✅ Exported STEP file (industry standard)

**And most importantly:**
✅ NO AI touched geometry generation
✅ NO guessing of dimension assignments
✅ Human confirmed critical decisions

---

## This is Professional CAD Reality

The workflow will **never be fully automatic** - and that's **not a failure**, that's professional reality.

This is not "AI CAD generator".

This is **"AI-assisted CAD reconstruction & acceleration tool"**.

And that's:
- ✅ Realistic
- ✅ Sellable
- ✅ Defensible
- ✅ Actually useful
