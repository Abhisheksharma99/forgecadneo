# Troubleshooting Guide

## Error: "Insufficient diameters for revolved part: found 0, need ≥2"

### Root Cause

This error occurs when you're using the **OLD pipeline** which has strict requirements, rather than the **NEW view-based pipeline** which is more flexible.

### Quick Fix

**Use the correct API endpoint:**

❌ **OLD (causes this error):**
- `/api/v2/extract`
- `/api/v2/generate`
- `/api/unified/process-stream`

✅ **NEW (handles simple drawings):**
- `/api/view-pipeline/step1/identify-views`
- `/api/view-pipeline/step2/confirm-views`
- `/api/view-pipeline/step3/extract-dimensions`
- `/api/view-pipeline/step4/generate-skeleton`
- `/api/view-pipeline/step5/edit-parametric`
- `/api/view-pipeline/step6/export-final`

### Why This Happens

The old pipeline (`axis_resolver.py`) requires:
- At least 2 diameter dimensions
- At least 1 axial dimension
- Strict validation before proceeding

The new pipeline (`skeleton_generator.py`):
- ✅ Works with 0 dimensions (uses defaults)
- ✅ Works with simple drawings
- ✅ Allows human confirmation
- ✅ More flexible and user-friendly

### Solution 1: Use the New Pipeline (Recommended)

```bash
# Step 1: Identify views
curl -X POST http://localhost:8000/api/view-pipeline/step1/identify-views \
  -F "file=@simple_drawing.pdf"

# Get drawing_id from response, then...

# Step 2: Confirm views
curl -X POST "http://localhost:8000/api/view-pipeline/step2/confirm-views?drawing_id=YOUR_ID" \
  -H "Content-Type: application/json" \
  -d '{"views": [{"id": "front", "view_type": "orthographic_front", "bbox": {...}, "confirmed": true}]}'

# Step 3: Extract dimensions (will use defaults if none found)
curl -X POST "http://localhost:8000/api/view-pipeline/step3/extract-dimensions?drawing_id=YOUR_ID"

# Step 4: Generate skeleton (uses default 50mm x 100mm if no dims)
curl -X POST "http://localhost:8000/api/view-pipeline/step4/generate-skeleton?drawing_id=YOUR_ID"

# Step 5: Edit (add chamfers, fillets, etc.)
curl -X POST "http://localhost:8000/api/view-pipeline/step5/edit-parametric?drawing_id=YOUR_ID" \
  -d '[{"type": "fillet", "parameters": {"radius": 5}}]'

# Step 6: Export
curl -X POST "http://localhost:8000/api/view-pipeline/step6/export-final?drawing_id=YOUR_ID" \
  -d '["step"]'
```

### Solution 2: Fix Your Drawing

If you want to use the old pipeline, ensure your drawing has:

1. **At least 2 diameter dimensions** with Ø symbol
   - Example: Ø25, Ø50

2. **At least 1 length dimension**
   - Example: 100, 200mm

3. **Clear dimension labels visible to OCR**

### Solution 3: Bypass the Old Pipeline Validation

If you need to use the old pipeline for some reason, you can modify `app/ai/axis_resolver.py`:

```python
# Line 79-83, change from:
if len(diameters) < 2:
    raise NeedsHumanReview(
        f"Insufficient diameters for revolved part: found {len(diameters)}, need ≥2"
    )

# To:
if len(diameters) < 1:
    # Use default dimensions
    diameters = [
        RadialDimension(value=50.0, symbol="Ø", tolerance=None, fit=None),
        RadialDimension(value=25.0, symbol="Ø", tolerance=None, fit=None)
    ]
    warnings.append("⚠️ Insufficient diameters found - using defaults (Ø50, Ø25)")
```

## Error: "No dimensions extracted from view"

This is a **warning**, not an error. The new pipeline will proceed with default dimensions:

- Default diameter: 50mm
- Default length: 100mm

### What to do:

1. **Check the warning message** - it tells you exactly what to do
2. **Proceed to Step 4** - skeleton will be generated with defaults
3. **Edit in Step 5** - manually adjust dimensions using parametric operations
4. **Or retry** - upload a clearer/labeled drawing

### Making Drawings Work Better

For best results, your drawings should have:

✅ **Clear dimension labels**
- Use standard symbols: Ø (diameter), R (radius), □ (square)
- Include numeric values
- Use legible fonts

✅ **High resolution**
- At least 1200x900 pixels
- Clear, not blurry
- Good contrast

✅ **Standard views**
- Front, top, side views clearly separated
- Section views labeled (SECTION A-A)
- Detail views labeled (DETAIL B)

## Error: "OpenAI client not configured"

### Cause
The `OPENAI_API_KEY` environment variable is not set.

### Solution

```bash
# Set in terminal
export OPENAI_API_KEY="sk-your-key-here"

# Or in .env file
echo "OPENAI_API_KEY=sk-your-key-here" > /Users/abhisheksharma/work/forgecadneo/cad-backend/.env

# Restart server
uvicorn app.main:app --reload
```

## Error: "pythonOCC not installed"

### Cause
The CAD kernel (pythonOCC) is not installed.

### Solution

```bash
conda install -c conda-forge pythonocc-core
```

## Performance: Slow AI Vision Calls

### Cause
OpenAI Vision API can be slow (5-15 seconds per call).

### Solutions

1. **Use smaller images** - resize to 1200x900 before upload
2. **Cache results** - the view pipeline stores intermediate results
3. **Skip view identification** - if you know the view layout, manually specify it in Step 2

## Best Practices

### For Simple Drawings
- Use the **new view pipeline** (`/api/view-pipeline`)
- Accept default dimensions if extraction fails
- Edit dimensions manually in Step 5

### For Complex Drawings
- Ensure drawings are high quality
- Label all views clearly
- Include all critical dimensions
- Use human confirmation in Step 2

### For Production
- Set up proper caching (Redis)
- Use persistent storage for generated files
- Monitor OpenAI API usage/costs
- Implement rate limiting

## Getting Help

If you're still having issues:

1. Check server logs for detailed error messages
2. Verify your drawing quality and labeling
3. Try the health endpoint: `GET /api/view-pipeline/health`
4. Check the implementation docs: `VIEW_PIPELINE_IMPLEMENTATION.md`

## API Endpoint Reference

| Endpoint | Pipeline | Purpose | Handles Simple Drawings |
|----------|----------|---------|------------------------|
| `/api/view-pipeline/*` | New | View-based workflow | ✅ Yes |
| `/api/v2/*` | Old | Two-phase workflow | ❌ No (strict validation) |
| `/api/unified/*` | Old | Streaming workflow | ❌ No (strict validation) |
| `/api/geometry/*` | Core | Direct geometry API | ✅ Yes (manual input) |

**Recommendation: Always use `/api/view-pipeline/*` for PDF/image inputs.**
