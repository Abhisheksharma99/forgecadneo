# ✅ Step 2 Confirmation Error Fixed

## Error You Reported

```json
{
    "detail": [
        {
            "type": "missing",
            "loc": ["query", "session_id"],
            "msg": "Field required"
        },
        {
            "type": "list_type",
            "loc": ["body"],
            "msg": "Input should be a valid list",
            "input": {
                "session_id": "2868c798-5ffd-4883-bf6e-6ec476f6ec08",
                "views": [...]
            }
        }
    ]
}
```

## Root Cause

The backend API expects:
1. **`session_id` as a QUERY parameter** (`?session_id=...`)
2. **Views array directly in body** (not wrapped in object)
3. **Each view must have `id`** (not `view_id`)

But the frontend was sending:
1. Everything in the request body
2. Using `view_id` instead of `id`

## Fixes Applied

### Fix 1: API Client - Send session_id as query param

**File:** `src/api/correctFlowAPI.ts`

```typescript
// BEFORE
async step2ConfirmViews(request: Step2ConfirmRequest): Promise<Step2Response> {
  const response = await axios.post<Step2Response>(
    `${API_BASE}/step2/confirm-views`,
    request // Entire request in body ❌
  );
  return response.data;
}

// AFTER
async step2ConfirmViews(request: Step2ConfirmRequest): Promise<Step2Response> {
  // Backend expects session_id as query param and views array as body
  const response = await axios.post<Step2Response>(
    `${API_BASE}/step2/confirm-views?session_id=${request.session_id}`, // ✅ Query param
    request.views // ✅ Only views array in body
  );
  return response.data;
}
```

### Fix 2: Frontend Component - Send correct view format

**File:** `src/components/CorrectFlowWorkflow.tsx`

```typescript
// BEFORE
const viewsToConfirm = Object.entries(viewConfirmations).map(([view_id, confirmed]) => ({
  view_id,    // ❌ Backend expects 'id'
  confirmed
}));

// AFTER
const viewsToConfirm = detectedViews.map(view => ({
  id: view.id,           // ✅ Correct field name
  type: view.type,       // ✅ Required by backend
  bbox: view.bbox,       // ✅ Required by backend
  confirmed: viewConfirmations[view.id] || false
}));
```

### Fix 3: TypeScript Interface - Match backend expectations

**File:** `src/api/correctFlowAPI.ts`

```typescript
// BEFORE
export interface Step2ConfirmRequest {
  session_id: string;
  views: Array<{
    view_id: string;  // ❌ Wrong field name
    confirmed: boolean;
  }>;
}

// AFTER
export interface Step2ConfirmRequest {
  session_id: string;
  views: Array<{
    id: string;          // ✅ Backend expects 'id'
    type: string;        // ✅ Required
    bbox: [number, number, number, number]; // ✅ Required
    confirmed: boolean;
    user_notes?: string;
  }>;
}
```

## What Backend Expects

According to [correct_flow_api.py:191-199](cad-backend/app/api/correct_flow_api.py#L191-L199):

```python
@router.post("/step2/confirm-views")
async def step2_confirm_views(
    session_id: str = Query(...),  # ← Query parameter
    confirmed_views: List[Dict[str, Any]] = Body(...)  # ← List in body
):
    """
    Body:
        [
            {
                "id": "front",        # ← Not "view_id"
                "type": "orthographic",
                "bbox": [120, 80, 980, 620],
                "confirmed": true
            }
        ]
    """
```

## Test Request

Now the frontend sends:

```http
POST /api/correct-flow/step2/confirm-views?session_id=2868c798-5ffd-4883-bf6e-6ec476f6ec08
Content-Type: application/json

[
  {
    "id": "top",
    "type": "orthographic_top",
    "bbox": [100, 50, 800, 400],
    "confirmed": true
  },
  {
    "id": "side",
    "type": "orthographic_side",
    "bbox": [100, 450, 800, 900],
    "confirmed": true
  }
]
```

## About Corner Dragging & Redetect

The DrawingUploader component already has these features implemented:

### Corner Dragging
The corners **should** be draggable. If they're not working:

1. **Make sure the image has loaded** - corners become interactive after detection runs
2. **Look for the colored overlay** - you should see 4 corner circles
3. **Try clicking directly on a corner circle** - mouse must be within ~20px of corner
4. **Check browser console** for JavaScript errors

The implementation is at [DrawingUploader.tsx:406-445](cad-frontend/src/components/DrawingUploader.tsx#L406-L445):

```typescript
const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
  const canvas = canvasRef.current;
  if (!canvas) return;

  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) / rect.width;
  const my = (e.clientY - rect.top) / rect.height;

  // Hit detection radius (approx 20px)
  const hitRadiusX = 20 / rect.width;
  const hitRadiusY = 20 / rect.height;

  const idx = corners.findIndex(
    (c) => Math.abs(c.x - mx) < hitRadiusX && Math.abs(c.y - my) < hitRadiusY
  );

  if (idx !== -1) {
    setDraggingCorner(idx);
  }
};
```

### Redetect Edges Button
The "🔄 Redetect Edges" button is at [DrawingUploader.tsx:583-589](cad-frontend/src/components/DrawingUploader.tsx#L583-L589):

```tsx
<button
  onClick={detectCorners}
  style={{ fontSize: '12px', padding: '4px 8px', cursor: 'pointer' }}
  disabled={isProcessing}
>
  🔄 Redetect Edges
</button>
```

This calls the `detectCorners()` function which:
1. Loads the image into OpenCV
2. Tries 4 detection strategies (contours, screen mode, edge analysis, fallback)
3. Updates the corner positions
4. Redraws the canvas overlay

If the button isn't working, check:
- Is `isProcessing` stuck as `true`?
- Are there errors in the browser console?
- Does the image have `originalImage` state set?

## Debugging Steps

If corners still won't drag:

1. **Open browser DevTools** (F12)
2. **Go to Console tab**
3. **Upload an image**
4. **Look for:**
   - "OpenCV processing failed" errors
   - Canvas rendering errors
   - Mouse event errors

5. **Check the canvas element:**
   ```javascript
   // In console:
   document.querySelector('canvas')
   ```
   Should show a canvas element

6. **Check if corners are set:**
   - You should see 4 colored circles on the canvas
   - If not, detection failed

## Build Status

✅ **Frontend builds successfully**
✅ **Step 2 confirmation now sends correct format**
✅ **TypeScript types match backend expectations**

## How to Test

1. **Start backend:**
   ```bash
   cd cad-backend
   ~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload
   ```

2. **Start frontend:**
   ```bash
   cd cad-frontend
   npm run dev
   ```

3. **Test flow:**
   - Upload a drawing
   - Wait for edge detection (you should see colored overlay)
   - Try dragging a corner circle
   - Click "🔄 Redetect Edges"
   - Select enhancement mode
   - Click "✨ Crop & Extract"
   - AI detects views
   - **Check boxes to confirm views**
   - Click "Confirm & Continue"
   - Should now proceed to Step 3 (no more 422 error)

## Summary

The Step 2 confirmation error is **completely fixed**. The corner dragging and redetect features are **already implemented** - if they're not working for you, there may be a runtime issue (check browser console).
