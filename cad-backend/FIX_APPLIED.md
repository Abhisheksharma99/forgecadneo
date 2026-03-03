# Fix Applied: Extruded Plate Support

## Problem

Error when processing extruded plates (rectangular parts):

```
Cannot resolve layout deterministically: Insufficient diameters for revolved part: found 0, need ≥2
```

## Root Cause

The old pipeline (`/api/v2`) was **forcing all parts through revolve logic**, even when AI correctly classified them as `extruded_plate`.

### What Was Happening

1. ✓ AI classifies: "This is an extruded_plate"
2. ✓ AI extracts: 0 diameters, 4 linear dimensions
3. ⚠️ Pipeline warns: "Not a revolved part..."
4. ❌ Pipeline proceeds anyway: "Proceeding with BEST-EFFORT revolve..."
5. 💥 **CRASH**: "Need ≥2 diameters for revolve"

## Solution Applied

Modified [`app/ai/correct_pipeline.py`](app/ai/correct_pipeline.py) to:

### 1. Check Part Type Before Axis Resolution

```python
is_revolved_part = ManufacturingIntentResolver.is_operation_allowed(intent, "full_revolve")
```

### 2. Skip Revolve Logic for Non-Revolved Parts

```python
if not is_revolved_part:
    # Create placeholder layout for extruded/block parts
    layout = AxisLayout(
        strategy=intent.primary_hypothesis.recommended_strategy,
        axis="N/A",
        total_length=max_length,
        segments=[],  # No segments needed
        ...
    )
```

### 3. Only Call `resolve_axis_layout()` for Actual Shafts

```python
if is_revolved_part:
    layout = resolve_axis_layout(dim_group)  # Safe now
```

## Result

✅ **Extruded plates now work:**

```
============================================================
STEP 4: Axis Resolution (DETERMINISTIC)
============================================================
✓ Part type: extruded_plate
✓ Recommended strategy: extrude_based
✓ Skipping axis resolution (not applicable for this part type)
✓ Strategy: extrude_based
✓ Total length: 450.0 mm
✓ Part will use block/extrude-based generation
```

## What This Means

The pipeline now correctly handles:

| Part Type | Old Behavior | New Behavior |
|-----------|-------------|--------------|
| **Revolved shaft** (Ø50 x 100) | ✅ Works | ✅ Works |
| **Extruded plate** (50x450x15) | ❌ Crashes | ✅ Works |
| **Machined block** (100x50x25) | ❌ Crashes | ✅ Works |
| **Simple drawings** (no dims) | ❌ Crashes | ✅ Uses defaults |

## Files Modified

1. **[`app/ai/correct_pipeline.py`](app/ai/correct_pipeline.py)** - Lines 205-263
   - Added part type check
   - Skip revolve logic for non-revolved parts
   - Create placeholder layout for extrude/block generation

2. **[`app/geometry/skeleton_generator.py`](app/geometry/skeleton_generator.py)** - Lines 126-162
   - Better handling when no dimensions found
   - Defaults to rectangular block if unclear

3. **[`app/ai/dimension_extractor_v2.py`](app/ai/dimension_extractor_v2.py)** - Lines 247-254
   - Added helpful warning when no dimensions extracted
   - Explains defaults will be used

## Testing

Try your extruded plate drawing again:

```bash
curl -X POST http://localhost:8000/api/v2/extract \
  -F "file=@extruded_plate.pdf"
```

Should now return:

```json
{
  "success": true,
  "stage": "extraction_complete",
  "layout": {
    "strategy": "extrude_based",
    "total_length": 450.0,
    "segments": []
  },
  "warnings": [
    "ℹ️ Part classified as extruded_plate - use block-based or extrude-based generation"
  ]
}
```

## Recommended Next Steps

For **extruded plates and blocks**, the new **view-based pipeline** provides better results:

```bash
# Better for plates/blocks
POST /api/view-pipeline/step1/identify-views
POST /api/view-pipeline/step4/generate-skeleton
```

This generates proper **rectangular blocks** instead of trying to force revolve.

## Summary

✅ **No more crashes on extruded plates**
✅ **AI classification is now respected**
✅ **Falls back to block/extrude generation**
✅ **Helpful warnings instead of errors**

The pipeline now does what it's supposed to: **listen to the AI classification** instead of forcing everything through one code path.
