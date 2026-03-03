# Frontend Integration Plan - Visual Verification at Every Step

## The Problem You Identified

The current backend implementation is **headless** - no visual feedback for users to verify:
- ❌ Can't see how OpenCV preprocessed the image
- ❌ Can't see which sections LLM detected as views
- ❌ Can't see cropped views before confirming
- ❌ Can't see which dimensions were extracted and where
- ❌ Can't see annotated image showing OCR results
- ❌ Can't see 3D model while referencing original drawing
- ❌ Missing STL and IGES export options

## The Solution: Visual Feedback at Every Step

```
Upload Drawing
     ↓
[SCREEN 1] Preprocessing Visualization
     - Show: Original vs Enhanced vs Edge-Detected
     - User can see OpenCV improvements
     ↓
[SCREEN 2] View Detection Confirmation
     - Show: Original with colored bounding boxes
     - Each view highlighted (Front=Red, Top=Blue, Section=Green)
     - Confidence scores on each box
     ↓
[SCREEN 3] Cropped View Gallery
     - Show: All detected views as separate images
     - User confirms each view type
     ↓
[SCREEN 4] Dimension Extraction Visualization
     - Show: Cropped view with OCR annotations
     - Dimensions highlighted with colored boxes
     - Arrows showing dimension lines
     ↓
[SCREEN 5] Dimension Verification & Editing
     - Show: Side-by-side (Original + Annotated)
     - User can edit wrong values
     ↓
[SCREEN 6] 3D Model with 2D Reference
     - Show: Split screen (Drawing + 3D Model)
     - Synchronized highlighting
     - Edit operations visible on both
     ↓
[SCREEN 7] Export Options
     - Download STEP, IGES, STL
     - Preview thumbnails
```

---

## Implementation Roadmap

### PHASE 1: OpenCV Image Preprocessing (Visual Pipeline)

**Module:** `app/vision/image_preprocessor.py`

**What it does:**
1. **Edge Detection** - Show detected edges overlaid on original
2. **Contrast Enhancement** - Show improved contrast
3. **Noise Reduction** - Show denoised image
4. **Deskewing** - Show straightened image
5. **Binarization** - Show black & white threshold

**API Endpoint:**
```python
GET /api/correct-flow/visualize/preprocessing/{session_id}
```

**Returns:**
```json
{
  "original_url": "/images/original.png",
  "enhanced_url": "/images/enhanced.png",
  "edges_url": "/images/edges.png",
  "denoised_url": "/images/denoised.png",
  "binary_url": "/images/binary.png",
  "preprocessing_applied": ["clahe", "bilateral_filter", "canny_edges"]
}
```

**Frontend Display:**
```
┌─────────────┬─────────────┬─────────────┐
│  Original   │  Enhanced   │ Edge Detect │
│   Image     │   (CLAHE)   │   (Canny)   │
└─────────────┴─────────────┴─────────────┘
```

---

### PHASE 2: View Detection Visualization

**Module:** `app/vision/view_annotator.py`

**What it does:**
1. Draw bounding boxes on original image
2. Color-code by view type:
   - 🔴 Front view (orthographic)
   - 🔵 Top view
   - 🟢 Section views
   - 🟡 Detail views
3. Add labels with confidence scores
4. Create clickable regions

**API Endpoint:**
```python
GET /api/correct-flow/visualize/detected-views/{session_id}
```

**Returns:**
```json
{
  "annotated_image_url": "/images/views_annotated.png",
  "views": [
    {
      "id": "front",
      "bbox": [120, 80, 980, 620],
      "color": "#FF0000",
      "label": "Front (96% confident)",
      "clickable_region": "rect_1"
    }
  ]
}
```

**Frontend Display:**
```
┌────────────────────────────────────────┐
│                                        │
│  ┏━━━━━━━━━━┓         ┏━━━━━━━┓      │
│  ┃ Front    ┃         ┃Section┃      │
│  ┃ View     ┃         ┃ A-A   ┃      │
│  ┃ 96%      ┃         ┃ 93%   ┃      │
│  ┗━━━━━━━━━━┛         ┗━━━━━━━┛      │
│  (Red Box)            (Green Box)     │
└────────────────────────────────────────┘
Click any view to see cropped version
```

---

### PHASE 3: Cropped View Gallery

**API Endpoint:**
```python
GET /api/correct-flow/visualize/cropped-gallery/{session_id}
```

**Returns:**
```json
{
  "views": [
    {
      "id": "front",
      "type": "orthographic_front",
      "cropped_url": "/images/crop_front.png",
      "thumbnail_url": "/images/thumb_front.png",
      "confidence": 0.96,
      "dimensions": "860x540px"
    },
    {
      "id": "section_a",
      "type": "section",
      "cropped_url": "/images/crop_section_a.png",
      "thumbnail_url": "/images/thumb_section_a.png",
      "confidence": 0.93
    }
  ]
}
```

**Frontend Display:**
```
Select views to confirm:

┌──────────┐  ┌──────────┐  ┌──────────┐
│  Front   │  │   Top    │  │Section A │
│  View    │  │  View    │  │   View   │
│  96%     │  │  91%     │  │   93%    │
│ [✓ Confirm]│ [✓ Confirm]│ [✓ Confirm]│
└──────────┘  └──────────┘  └──────────┘
```

---

### PHASE 4: Dimension Extraction Visualization

**Module:** `app/vision/dimension_annotator.py`

**What it does:**
1. Highlight detected dimension text (OCR bounding boxes)
2. Draw dimension lines/arrows
3. Color-code by type:
   - 🔴 Diameter (Ø)
   - 🔵 Radius (R)
   - 🟢 Linear dimensions
   - 🟡 Angular dimensions
   - 🟣 Chamfers
4. Label each dimension with extracted value

**API Endpoint:**
```python
GET /api/correct-flow/visualize/dimensions-overlay/{session_id}/{view_id}
```

**Returns:**
```json
{
  "view_id": "front",
  "original_crop_url": "/images/crop_front.png",
  "annotated_url": "/images/crop_front_annotated.png",
  "dimensions": [
    {
      "value": 185,
      "symbol": "Ø",
      "bbox": [450, 300, 80, 30],
      "color": "#FF0000",
      "annotation": "Ø185 +0.072/-0.046"
    },
    {
      "value": 130,
      "symbol": "R",
      "bbox": [200, 150, 50, 25],
      "color": "#0000FF",
      "annotation": "R130"
    }
  ]
}
```

**Frontend Display:**
```
Front View - Extracted Dimensions:

┌────────────────────────────────┐
│         ┌──→ Ø185 ←──┐         │
│         │            │         │
│    R130 │            │         │
│    ↓    │            │         │
│  ┌─────┬┴────────────┴─┐       │
│  │     │               │       │
│  │     │     Part      │       │
│  │     │               │       │
│  └─────┴───────────────┘       │
│         ← 290 →                │
└────────────────────────────────┘

Legend:
🔴 Diameter (Ø185)
🔵 Radius (R130)
🟢 Length (290)
```

---

### PHASE 5: Dimension Verification Screen

**API Endpoint:**
```python
GET /api/correct-flow/visualize/comparison/{session_id}/{view_id}
POST /api/correct-flow/edit/dimensions/{session_id}/{view_id}
```

**Returns (GET):**
```json
{
  "triple_view": {
    "original_url": "/images/original.png",
    "preprocessed_url": "/images/preprocessed.png",
    "annotated_url": "/images/annotated.png"
  },
  "dimensions_editable": [
    {
      "id": "dim_1",
      "type": "diameter",
      "value": 185,
      "symbol": "Ø",
      "confidence": 0.95,
      "editable": true
    }
  ]
}
```

**Frontend Display:**
```
Verify Extracted Dimensions:

┌─────────────┬─────────────┬─────────────┐
│  Original   │ Preprocessed│  Annotated  │
└─────────────┴─────────────┴─────────────┘

Extracted Dimensions:
┌────────────────────────────────────┐
│ Type     │ Value  │ Symbol │ Edit  │
├────────────────────────────────────┤
│ Diameter │ 185    │ Ø      │ [✎]   │
│ Radius   │ 130    │ R      │ [✎]   │
│ Length   │ 290    │ -      │ [✎]   │
└────────────────────────────────────┘

[Confirm All] [Edit Selected] [Re-extract]
```

---

### PHASE 6: 3D Model Viewer with 2D Reference

**API Endpoint:**
```python
GET /api/correct-flow/preview/split-view/{session_id}
GET /api/correct-flow/preview/3d/{model_id}/stl
GET /api/correct-flow/preview/3d/{model_id}/thumbnail
```

**Returns:**
```json
{
  "drawing_reference": {
    "annotated_url": "/images/annotated_full.png",
    "active_view": "front"
  },
  "model_3d": {
    "stl_url": "/models/skeleton_123.stl",
    "thumbnail_url": "/models/thumb_123.png",
    "parameters": {
      "diameter": 185,
      "length": 290
    }
  },
  "editing_operations": [
    {"type": "fillet", "label": "Add Fillet"},
    {"type": "chamfer", "label": "Add Chamfer"}
  ]
}
```

**Frontend Display:**
```
Edit 3D Model (Reference Drawing Visible):

┌──────────────────┬──────────────────┐
│  2D Reference    │   3D Model       │
│                  │                  │
│  ┌────────────┐  │   ╱╲             │
│  │   Ø185     │  │  │  │            │
│  │     ↓      │  │  │  │ ← skeleton │
│  │  ┌─────┐   │  │  │  │            │
│  │  │     │   │  │   ╲╱             │
│  │  └─────┘   │  │                  │
│  │   ← 290    │  │  [Rotate]        │
│  └────────────┘  │  [Zoom]          │
│                  │                  │
│  Dimensions:     │  Operations:     │
│  • Ø185mm       │  • Add Fillet    │
│  • R130mm       │  • Add Chamfer   │
│  • 290mm length │  • Boolean Cut   │
└──────────────────┴──────────────────┘
```

---

### PHASE 7: Multi-Format Export

**API Endpoint:**
```python
POST /api/correct-flow/step7/export-all
```

**Body:**
```json
{
  "session_id": "abc-123",
  "formats": ["step", "iges", "stl"],
  "stl_quality": "high"
}
```

**Returns:**
```json
{
  "export_id": "exp-789",
  "downloads": {
    "step": {
      "url": "/download/exp-789/part.step",
      "size": "2.4 MB",
      "thumbnail": "/preview/exp-789.png"
    },
    "iges": {
      "url": "/download/exp-789/part.iges",
      "size": "2.1 MB"
    },
    "stl": {
      "url": "/download/exp-789/part.stl",
      "size": "1.8 MB",
      "preview_3d": "/preview/exp-789.stl"
    }
  }
}
```

**Frontend Display:**
```
Export Complete - Download Your Files:

┌─────────────────────────────────────┐
│ STEP File (Industry Standard)      │
│ ├─ Size: 2.4 MB                    │
│ └─ [Download] [Preview]            │
├─────────────────────────────────────┤
│ IGES File (Legacy Compatibility)   │
│ ├─ Size: 2.1 MB                    │
│ └─ [Download]                      │
├─────────────────────────────────────┤
│ STL File (3D Printing)              │
│ ├─ Size: 1.8 MB                    │
│ └─ [Download] [View 3D]            │
└─────────────────────────────────────┘

[Download All as ZIP]
```

---

## Implementation Files to Create

### 1. Vision Processing Modules

```
app/vision/
├── __init__.py
├── image_preprocessor.py      # OpenCV preprocessing
├── view_annotator.py           # Draw bboxes on original
├── dimension_annotator.py      # Annotate dimensions
└── model_renderer.py           # 3D preview generation
```

### 2. Visualization API

```
app/api/visualization_api.py
```

Contains:
- `/visualize/preprocessing/{session_id}`
- `/visualize/detected-views/{session_id}`
- `/visualize/cropped-gallery/{session_id}`
- `/visualize/dimensions-overlay/{session_id}/{view_id}`
- `/visualize/comparison/{session_id}/{view_id}`
- `/preview/3d/{model_id}/stl`
- `/preview/3d/{model_id}/thumbnail`
- `/preview/split-view/{session_id}`

### 3. Dimension Editing API

```
app/api/dimension_editor_api.py
```

Contains:
- `POST /edit/dimensions/{session_id}/{view_id}` - Edit extracted values
- `POST /edit/regenerate` - Re-run OCR after corrections

### 4. Export Enhancements

Update `app/api/correct_flow_api.py`:
- Add STL export back to step7
- Add IGES export back to step7
- Add batch export (all 3 formats)
- Add preview thumbnail generation

---

## Missing Exporters to Re-add

### STL Exporter

**File:** `app/exporters/stl_exporter.py`

```python
from OCC.Core.StlAPI import StlAPI_Writer
from OCC.Core.TopoDS import TopoDS_Shape

def export_stl(shape: TopoDS_Shape, output_path: str, quality: str = "medium"):
    """
    Export shape to STL for 3D printing/preview.

    quality: "low" (fast), "medium", "high" (slow but detailed)
    """
    writer = StlAPI_Writer()

    # Set quality
    deflection = {
        "low": 1.0,
        "medium": 0.5,
        "high": 0.1
    }[quality]

    writer.SetDeflection(deflection)
    writer.Write(shape, output_path)
```

### IGES Exporter

Already exists at `app/exporters/iges_exporter.py` - verify it works.

---

## Frontend Component Examples

### React Example: Preprocessing Viewer

```jsx
import React, { useState, useEffect } from 'react';

function PreprocessingViewer({ sessionId }) {
  const [images, setImages] = useState(null);

  useEffect(() => {
    fetch(`/api/correct-flow/visualize/preprocessing/${sessionId}`)
      .then(res => res.json())
      .then(data => setImages(data));
  }, [sessionId]);

  if (!images) return <div>Loading...</div>;

  return (
    <div className="preprocessing-viewer">
      <h2>Image Preprocessing Steps</h2>
      <div className="image-grid">
        <div className="image-card">
          <img src={images.original_url} alt="Original" />
          <p>Original</p>
        </div>
        <div className="image-card">
          <img src={images.enhanced_url} alt="Enhanced" />
          <p>Enhanced (CLAHE)</p>
        </div>
        <div className="image-card">
          <img src={images.edges_url} alt="Edges" />
          <p>Edge Detection</p>
        </div>
      </div>
    </div>
  );
}
```

### React Example: View Confirmation

```jsx
function ViewConfirmation({ sessionId }) {
  const [views, setViews] = useState([]);

  const confirmView = (viewId) => {
    setViews(views.map(v =>
      v.id === viewId ? {...v, confirmed: true} : v
    ));
  };

  const submitConfirmation = async () => {
    await fetch(`/api/correct-flow/step2/confirm-views?session_id=${sessionId}`, {
      method: 'POST',
      body: JSON.stringify(views)
    });
  };

  return (
    <div className="view-confirmation">
      <h2>Confirm Detected Views</h2>
      <div className="view-gallery">
        {views.map(view => (
          <div key={view.id} className="view-card">
            <img src={`/api/correct-flow/step2/cropped-view/${sessionId}/${view.id}`} />
            <p>{view.type} ({(view.confidence * 100).toFixed(0)}%)</p>
            <button onClick={() => confirmView(view.id)}>
              {view.confirmed ? '✓ Confirmed' : 'Confirm'}
            </button>
          </div>
        ))}
      </div>
      <button onClick={submitConfirmation}>
        Proceed to Dimension Extraction
      </button>
    </div>
  );
}
```

---

## OpenCV Preprocessing Functions

```python
import cv2
import numpy as np

def enhance_drawing(image_path: str) -> dict:
    """Apply OpenCV preprocessing and return all intermediate steps"""

    # Read image
    img = cv2.imread(image_path)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # 1. Contrast enhancement (CLAHE)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
    enhanced = clahe.apply(gray)

    # 2. Noise reduction (Bilateral Filter)
    denoised = cv2.bilateralFilter(enhanced, 9, 75, 75)

    # 3. Edge detection (Canny)
    edges = cv2.Canny(denoised, 50, 150)

    # 4. Binarization (Adaptive Threshold)
    binary = cv2.adaptiveThreshold(
        denoised, 255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY, 11, 2
    )

    return {
        "original": img,
        "enhanced": enhanced,
        "denoised": denoised,
        "edges": edges,
        "binary": binary
    }
```

---

## Next Immediate Actions

1. **Create `app/vision/` modules** (image processing & annotation)
2. **Create `app/api/visualization_api.py`** (all visualization endpoints)
3. **Re-add STL exporter** to `app/exporters/`
4. **Update `correct_flow_api.py`** to include STL/IGES in step7
5. **Create frontend integration examples**

This will give you **FULL VISUAL FEEDBACK** at every step, letting you verify:
- ✅ How OpenCV preprocessed the image
- ✅ Which views LLM detected (with colored bboxes)
- ✅ All cropped views before confirming
- ✅ Which dimensions were extracted and where (annotated)
- ✅ 3D model preview while referencing 2D drawing
- ✅ Download in all 3 formats (STEP, IGES, STL)

Ready to implement?
