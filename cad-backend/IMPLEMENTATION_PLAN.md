# COMPLETE IMPLEMENTATION PLAN
## Based on Fix_agents_and_3d_models.txt

## CRITICAL UNDERSTANDING

The document specifies a **7-step workflow**. Currently, the codebase has:
- ❌ Old pipelines that violate the rules (axis_resolver trying to create geometry)
- ⚠️ Partial implementation of new view pipeline (incomplete)
- ❌ Missing human confirmation UI
- ❌ No proper deterministic CAD core

## THE CORRECT WORKFLOW (EXACTLY AS SPECIFIED)

```
2D PDF → STEP 1 (View ID) → STEP 2 (Human Confirm) → STEP 3 (OCR) →
STEP 4 (CAD Core) → STEP 5 (Skeleton) → STEP 6 (Edit) → STEP 7 (Export)
```

## DETAILED IMPLEMENTATION CHECKLIST

### STEP 1: View Identification (LLM + CV)

**Status:** ⚠️ Partially done (view_identifier.py exists but needs audit)

**Requirements from document:**
- ✅ NO geometry
- ✅ Ask ONLY for: bounding boxes, view type, confidence
- ✅ Detect view labels (A-A, SECTION, DETAIL)
- ✅ Understand projection relationships

**What needs to be done:**
1. [ ] Audit `app/ai/view_identifier.py`
2. [ ] Ensure prompt asks ONLY for bbox + type + confidence
3. [ ] Verify NO geometry inference in code
4. [ ] Test with sample drawing
5. [ ] Return format EXACTLY as document specifies:
```json
{
  "views": [
    {"id": "front", "type": "orthographic", "bbox": [x,y,w,h], "confidence": 0.96}
  ]
}
```

**Files to create/modify:**
- `app/ai/view_identifier.py` (AUDIT + FIX)
- `app/api/step1_view_identification.py` (NEW)

---

### STEP 2: Human Confirmation UI

**Status:** ❌ MISSING - This is the CRITICAL gate

**Requirements from document:**
- ✅ Show cropped images
- ✅ Show detected view name
- ✅ Show confidence
- ✅ Allow rename/swap
- ⚠️ **WITHOUT THIS, EVERYTHING DOWNSTREAM WILL BE GARBAGE**

**What needs to be done:**
1. [ ] Create endpoint that returns cropped view images
2. [ ] Store uploaded drawing temporarily
3. [ ] Crop each view using bbox from STEP 1
4. [ ] Return cropped images as base64 or URLs
5. [ ] Accept confirmation with possible edits:
   - User can rename views
   - User can adjust bboxes
   - User can mark views as "confirmed"
6. [ ] Block progression until ALL views confirmed

**Files to create:**
- `app/api/step2_view_confirmation.py` (NEW - CRITICAL)
- `app/schemas/confirmation_schemas.py` (NEW)
- `app/utils/image_cropper.py` (NEW)

**API Design:**
```python
# POST /api/correct-flow/step1/identify-views
# Returns: {"views": [...], "drawing_id": "..."}

# GET /api/correct-flow/step2/cropped-views/{drawing_id}/{view_id}
# Returns: cropped image file

# POST /api/correct-flow/step2/confirm-views
# Body: {"drawing_id": "...", "confirmed_views": [...]}
# Returns: {"success": true, "ready_for_step3": true}
```

---

### STEP 3: Dimension OCR (Per Confirmed View)

**Status:** ⚠️ Partially done (dimension_extractor_v2.py exists)

**Requirements from document:**
- ✅ Run OCR PER confirmed view (not full sheet!)
- ✅ Extract ONLY text + symbols
- ✅ NO geometry inference
- ✅ NO axis guessing

**What needs to be done:**
1. [ ] Audit `app/ai/dimension_extractor_v2.py`
2. [ ] Ensure it works on CROPPED views only
3. [ ] Verify output format matches document:
```json
{
  "view": "front",
  "dimensions": [
    {"type": "diameter", "value": 185, "symbol": "Ø", "tolerance": "+0.072/-0.046"},
    {"type": "radius", "value": 130, "symbol": "R"},
    {"type": "length", "value": 290}
  ]
}
```
4. [ ] Test accuracy on cropped vs full images

**Files to modify:**
- `app/ai/dimension_extractor_v2.py` (AUDIT + FIX)
- `app/api/step3_dimension_extraction.py` (NEW)

---

### STEP 4: Backend CAD Core (DETERMINISTIC)

**Status:** ❌ MISSING - Need pure rule-based logic

**Requirements from document:**
- ✅ pythonOCC / OCCT
- ✅ Fully deterministic
- ✅ Rule-based
- ⚠️ **NO AI AT ALL**
- ⚠️ **LLMs are done at this point**

**What needs to be done:**
1. [ ] Create `app/core/cad_kernel.py` - Pure deterministic logic
2. [ ] Input: Dimension lists from STEP 3
3. [ ] Output: Interpreted parameters (NO geometry yet)
4. [ ] Rules engine:
   - If diameters exist → revolved part
   - If only linear → extruded part
   - Match dimensions to features using RULES not AI
5. [ ] NO guessing - if ambiguous, ask human

**Files to create:**
- `app/core/cad_kernel.py` (NEW - PURE DETERMINISTIC)
- `app/core/dimension_interpreter.py` (NEW - RULE-BASED)
- `app/core/feature_matcher.py` (NEW - NO AI)

**Example Logic:**
```python
def interpret_dimensions(dims_by_view):
    """DETERMINISTIC - NO AI"""
    all_diameters = extract_all_diameters(dims_by_view)
    all_lengths = extract_all_lengths(dims_by_view)

    if len(all_diameters) >= 2:
        return create_revolved_part_spec(all_diameters, all_lengths)
    elif len(all_lengths) == 3:
        return create_block_spec(all_lengths)
    else:
        raise NeedsHumanInput("Cannot determine part type from dimensions")
```

---

### STEP 5: Generate Parametric Skeleton

**Status:** ⚠️ Exists but needs audit (skeleton_generator.py)

**Requirements from document:**
- ✅ Generate PARAMETRIC SKELETON, **NOT finished part**
- ✅ Examples: Base block, Primary bore, Symmetry plane, Reference faces
- ✅ Like SolidWorks initial sketch

**What needs to be done:**
1. [ ] Audit `app/geometry/skeleton_generator.py`
2. [ ] Ensure it creates ONLY skeleton:
   - Base cylinder OR base block
   - Primary bore if applicable
   - Reference planes
   - NO chamfers, NO fillets, NO details
3. [ ] Return editable parameters
4. [ ] Generate preview (simple wireframe/outline)

**Files to modify:**
- `app/geometry/skeleton_generator.py` (SIMPLIFY - remove details)
- `app/api/step5_skeleton_generation.py` (NEW)

---

### STEP 6: Parametric Editing

**Status:** ⚠️ Exists but needs audit (parametric_editor.py)

**Requirements from document:**
- ✅ User edits like CAD
- ✅ Add chamfers, fillets, tapers
- ✅ Boolean cut/fuse
- ✅ Maintain topology
- ✅ This is pythonOCC work, NOT AI

**What needs to be done:**
1. [ ] Audit `app/geometry/parametric_editor.py`
2. [ ] Ensure ALL operations are deterministic
3. [ ] NO AI assistance in this step
4. [ ] Operations:
   - `add_chamfer(edge_indices, distance, angle)`
   - `add_fillet(edge_indices, radius)`
   - `apply_taper(face_index, angle)`
   - `boolean_cut(tool_shape)`
   - `boolean_fuse(shape2)`
5. [ ] Return updated geometry + operation history

**Files to modify:**
- `app/geometry/parametric_editor.py` (AUDIT)
- `app/api/step6_parametric_editing.py` (NEW)

---

### STEP 7: STEP/IGES Export + Preview

**Status:** ✅ STEP exporter exists, needs audit

**Requirements from document:**
- ✅ Generate STEP / IGES
- ✅ Preview generation
- ✅ OCCT is industrial-grade

**What needs to be done:**
1. [ ] Audit `app/exporters/step_exporter.py`
2. [ ] Audit `app/exporters/iges_exporter.py`
3. [ ] Add STL export for preview
4. [ ] Generate thumbnail/preview image

**Files to modify:**
- `app/exporters/step_exporter.py` (VERIFY)
- `app/exporters/iges_exporter.py` (VERIFY)
- `app/exporters/preview_generator.py` (NEW)
- `app/api/step7_export.py` (NEW)

---

## CRITICAL RULES ENFORCEMENT

### Rule 1: LLM Never Creates Geometry
**Enforcement:**
- [ ] Audit ALL AI code (vision_agents.py, etc.)
- [ ] Ensure prompts ask ONLY for text/symbols/bboxes
- [ ] Remove any geometry generation from AI responses
- [ ] Add validation: reject AI responses with coordinate data

### Rule 2: LLM Never Assigns Dimensions to Faces
**Enforcement:**
- [ ] Remove dimension-to-face mapping from AI code
- [ ] This happens ONLY in STEP 4 (deterministic)
- [ ] Audit dimension_grouper.py, axis_resolver.py

### Rule 3: Humans Confirm View + Intent
**Enforcement:**
- [ ] STEP 2 MUST be mandatory (cannot skip)
- [ ] API blocks STEP 3 if STEP 2 not confirmed
- [ ] Add `confirmed: true` flag requirement

### Rule 4: Only Deterministic Code Touches CAD Kernel
**Enforcement:**
- [ ] Audit ALL geometry/* files
- [ ] Remove any AI calls from geometry code
- [ ] STEP 4-7 are AI-free zone
- [ ] Add assertion: no OpenAI client in geometry modules

### Rule 5: Ghost/Preview Models are Scaffolds
**Enforcement:**
- [ ] Skeleton is NOT final part
- [ ] Make this explicit in API responses
- [ ] UI must show "skeleton - requires editing"

---

## OLD CODE TO DEPRECATE/REMOVE

These violate the rules:

1. ❌ `app/ai/axis_resolver.py` - Tries to create geometry, not deterministic enough
2. ❌ `app/api/correct_pipeline_api.py` - Two-phase, not proper human confirmation
3. ❌ `app/api/unified_stream_api.py` - Skips human confirmation
4. ❌ Any AI code that returns coordinates/geometry

**Action:**
- [ ] Move to `app/deprecated/`
- [ ] Update imports
- [ ] Remove from main.py routers

---

## NEW API STRUCTURE

```
/api/correct-flow/
├── step1/
│   └── identify-views          (LLM: bbox only)
├── step2/
│   ├── get-cropped-view/:id    (Return cropped image)
│   └── confirm-views           (HUMAN GATE)
├── step3/
│   └── extract-dimensions      (LLM: text+symbols per view)
├── step4/
│   └── interpret-dimensions    (DETERMINISTIC: rules only)
├── step5/
│   └── generate-skeleton       (CAD: parametric base)
├── step6/
│   ├── add-chamfer
│   ├── add-fillet
│   ├── add-taper
│   └── boolean-operation
└── step7/
    ├── export-step
    ├── export-iges
    └── generate-preview
```

---

## FILES TO CREATE (NEW)

1. `app/api/correct_flow_api.py` - Main router for 7 steps
2. `app/core/cad_kernel.py` - Pure deterministic CAD logic
3. `app/core/dimension_interpreter.py` - Rule-based dimension interpretation
4. `app/utils/image_cropper.py` - Crop views from full drawing
5. `app/schemas/correct_flow_schemas.py` - Pydantic models for all steps
6. `app/exporters/preview_generator.py` - STL + thumbnail generation

## FILES TO MODIFY (AUDIT + FIX)

1. `app/ai/view_identifier.py` - Remove any geometry inference
2. `app/ai/dimension_extractor_v2.py` - Ensure per-view operation
3. `app/geometry/skeleton_generator.py` - Simplify to skeleton only
4. `app/geometry/parametric_editor.py` - Verify deterministic only
5. `app/exporters/step_exporter.py` - Add preview support
6. `app/main.py` - Register new correct-flow router

## FILES TO DEPRECATE

1. `app/ai/axis_resolver.py` → `app/deprecated/`
2. `app/ai/correct_pipeline.py` → `app/deprecated/` (wrong approach)
3. `app/api/correct_pipeline_api.py` → `app/deprecated/`
4. `app/api/unified_stream_api.py` → `app/deprecated/`

---

## TESTING PLAN

1. [ ] Unit tests for each step (isolated)
2. [ ] Integration test: Full workflow PDF → STEP
3. [ ] Test human confirmation gate (cannot skip)
4. [ ] Test deterministic CAD core (same input = same output)
5. [ ] Test parametric editing (operations work correctly)

---

## SUCCESS CRITERIA

✅ User uploads PDF
✅ STEP 1: System shows detected views with bboxes
✅ STEP 2: User confirms/edits views (CANNOT SKIP)
✅ STEP 3: System extracts dimensions per view
✅ STEP 4: System interprets dimensions (deterministic)
✅ STEP 5: System generates skeleton
✅ STEP 6: User adds chamfers/fillets
✅ STEP 7: System exports STEP file
✅ NO AI touches geometry generation
✅ NO dimension-to-face mapping by AI
✅ Human confirmation is mandatory

---

## IMPLEMENTATION ORDER

### Phase 1: Core Infrastructure (Days 1-2)
1. Create new API structure (`correct_flow_api.py`)
2. Implement image cropping utility
3. Create schemas for all steps
4. Set up proper error handling

### Phase 2: Steps 1-2 (Days 3-4)
1. Fix/verify view identification (STEP 1)
2. Implement human confirmation UI (STEP 2 - CRITICAL)
3. Test view detection → confirmation flow

### Phase 3: Step 3 (Day 5)
1. Fix dimension extraction per view
2. Test OCR accuracy on cropped vs full images

### Phase 4: Step 4-5 (Days 6-7)
1. Build deterministic CAD core
2. Create dimension interpreter (rule-based)
3. Simplify skeleton generator

### Phase 5: Step 6-7 (Days 8-9)
1. Verify parametric editing operations
2. Add preview generation
3. Test export functionality

### Phase 6: Integration & Cleanup (Day 10)
1. End-to-end integration tests
2. Deprecate old code
3. Documentation

---

## NEXT IMMEDIATE ACTIONS

1. Create `app/api/correct_flow_api.py` with all 7 step endpoints
2. Implement STEP 2 (human confirmation) - THE CRITICAL MISSING PIECE
3. Audit existing code against rules
4. Start deprecating rule-violating code

This is the COMPLETE implementation of the document requirements.
