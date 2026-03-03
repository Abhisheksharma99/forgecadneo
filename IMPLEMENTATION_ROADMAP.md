# ForgeCadNeo - Complete Implementation Roadmap

## ✅ **What's Been Built**

### Backend (Python + OpenCASCADE)
1. ✅ **Core Geometry Engine** - Exact B-Rep solid generation
2. ✅ **Feature Builders** - Revolve, Extrude, Holes, Slots, Fillets, Chamfers
3. ✅ **STEP/IGES/STL Exporters** - Manufacturing-grade file generation
4. ✅ **3-Tier Validation** - Schema → Geometric → Topological
5. ✅ **OCR Module** - Tesseract + OpenCV dimension extraction
6. ✅ **FastAPI Endpoints** - `/api/geometry/*` and `/api/ocr/*`

### Frontend (React + TypeScript)
1. ✅ **Parameter Editor** - JSON editing with validation feedback
2. ✅ **Generation Panel** - Trigger backend CAD operations
3. ✅ **STL Viewer** - Three.js mesh preview (visualization only)
4. ✅ **File Downloader** - STEP/IGES/STL download manager
5. ✅ **Drawing Uploader** - Document scanning component (started)

---

## 🚧 **What Needs Integration** (Based on Your Requirements)

### Phase 1: Document Scanning Pipeline

You want the Next.js scanner functionality integrated into the React frontend. Here's the plan:

#### 1. Enhanced Drawing Upload Component
**Location**: `cad-frontend/src/components/DrawingUploader.tsx` (partially done)

**Needs:**
- ✅ Basic file upload (done)
- ⚠️ OpenCV.js integration for edge detection (needs opencv-ts package)
- ⚠️ Perspective transform (needs full OpenCV pipeline)
- ⚠️ Image enhancement (CLAHE, bilateral filter, adaptive threshold)

**Integration Steps:**
```bash
cd cad-frontend
npm install opencv-ts
```

Then copy the OpenCV logic from your `package/src/app/page.tsx`:
- Lines 23-43: `houghLinesP` function
- Lines 120-169: `enhanceImage` and `detectImageType`
- Lines 280-428: `detectWithScreenMode`, `detectWithEdgeAnalysis`, `detectWithContours`
- Lines 517-577: `cropImage` with perspective transform

#### 2. OCR Dimension Extraction Component
**Location**: `cad-frontend/src/components/DimensionExtractor.tsx` (needs creation)

**Features:**
- Send processed image to `/api/ocr/extract-from-base64`
- Display extracted dimensions in table format
- Allow manual editing of OCR results
- Highlight dimensions on image overlay

**Example API Call:**
```typescript
const response = await axios.post('/api/ocr/extract-from-base64', {
  image_data: processedImageBase64,
  preprocess: true
});

// Response: { dimensions: [...], features: [...], confidence: 0.85 }
```

#### 3. Interactive 3D Verification Component
**Location**: `cad-frontend/src/components/DimensionVerifier.tsx` (needs creation)

**Features:**
- Display STL preview with dimension annotations
- Click dimension on 3D model → edit value
- Hover over edge → show dimension callout
- Color-code verified vs unverified dimensions

**Tech Stack:**
- Three.js for 3D rendering
- React Three Fiber for hooks
- CSS2DRenderer for dimension labels in 3D space

**Example:**
```typescript
// Dimension annotation in 3D
<Html position={[x, y, z]} center>
  <div className="dimension-label" onClick={() => editDimension(id)}>
    Ø{diameter}mm ✏️
  </div>
</Html>
```

---

### Phase 2: Complete Workflow Integration

#### Workflow Steps (What User Should Experience):

```
1. Upload Drawing
   ├─ Drag & drop image/PDF
   ├─ Auto-detect document edges (OpenCV)
   ├─ Adjust corners manually if needed
   └─ Select enhancement (Original/BW/Contrast)

2. Process & Extract
   ├─ Apply perspective transform
   ├─ Send to backend OCR endpoint
   ├─ Extract dimensions (Ø10, R5, 25mm, etc.)
   └─ Detect features (holes, fillets, threads)

3. Verify Dimensions
   ├─ Show extracted dimensions in table
   ├─ Display on image with bounding boxes
   ├─ Generate preliminary 3D preview
   └─ User clicks to edit incorrect values

4. Generate JSON
   ├─ Convert OCR data → PartDefinition JSON
   ├─ Show in Parameter Editor
   ├─ User adds missing features manually
   └─ Validate before geometry generation

5. Generate Geometry
   ├─ Send JSON to `/api/geometry/generate`
   ├─ Backend creates B-Rep solid (OCCT)
   ├─ Return STEP (manufacturing) + STL (preview)
   └─ Display 3D model with dimensions

6. Verify & Edit
   ├─ Hover over 3D model → see dimension
   ├─ Click dimension → edit value
   ├─ Re-generate if changed
   └─ Download STEP for manufacturing
```

---

## 🔧 **Implementation Tasks (Priority Order)**

### High Priority
1. **Integrate OpenCV.js into DrawingUploader** (replace simple crop with full pipeline)
   - Install `opencv-ts` package
   - Copy detection functions from your Next.js app
   - Test with sample engineering drawings

2. **Create DimensionExtractor Component**
   - Display OCR results in editable table
   - Highlight dimensions on image
   - Allow click-to-edit

3. **Backend OCR Testing**
   - Install Tesseract: `apt-get install tesseract-ocr`
   - Test `/api/ocr/extract-from-upload` with real drawings
   - Tune OCR parameters for engineering drawings

### Medium Priority
4. **3D Dimension Annotations**
   - Add CSS2DRenderer to STLViewer
   - Create clickable dimension labels
   - Sync labels with Parameter Editor

5. **Auto-Generate PartDefinition from OCR**
   - Improve `generate_part_definition_from_ocr` in backend
   - Add feature inference (hole count, fillet detection)
   - Map OCR dimensions to feature parameters

### Low Priority (Polish)
6. **Batch Processing**
   - Multi-page PDF support
   - Process multiple drawings → assembly
   - Export combined STEP file

7. **AI-Assisted Feature Detection**
   - Use LLM to interpret drawing views (front/side/top)
   - Suggest feature types from text callouts
   - Generate full 3D model from orthographic projections

---

## 📦 **Missing Packages**

### Backend
```bash
cd cad-backend
pip install opencv-python pytesseract numpy Pillow

# System dependency (Ubuntu/Debian)
apt-get install tesseract-ocr tesseract-ocr-eng

# Or macOS
brew install tesseract
```

### Frontend
```bash
cd cad-frontend
npm install opencv-ts jspdf
```

---

## 🧪 **Testing Plan**

### 1. Test Document Scanning
```bash
# Use your existing Next.js scanner
cd cad-frontend/package
npm run dev

# Test with sample engineering drawing
# Verify edge detection, enhancement, PDF export
```

### 2. Test OCR Extraction
```bash
# Start backend
cd cad-backend
docker-compose up  # or uvicorn app.main:app --reload

# Upload drawing to /api/ocr/extract-from-upload
curl -X POST http://localhost:8000/api/ocr/extract-from-upload \
  -F "file=@sample_shaft_drawing.jpg"

# Expected: dimensions array with Ø25, 100mm, R2, etc.
```

### 3. Test Complete Pipeline
```bash
# 1. Upload drawing in frontend
# 2. Process with OpenCV
# 3. Extract dimensions with OCR
# 4. Edit JSON manually
# 5. Generate geometry
# 6. Download STEP
# 7. Import into SolidWorks → verify dimensions
```

---

## 🎯 **Next Steps for You**

1. **Copy OpenCV Logic from Your Next.js App**
   - Take the detection functions from `package/src/app/page.tsx`
   - Integrate into `DrawingUploader.tsx`
   - Test with your existing sample images

2. **Test Backend OCR**
   ```bash
   cd cad-backend
   pip install opencv-python pytesseract numpy
   # macOS: brew install tesseract
   # Linux: apt-get install tesseract-ocr

   uvicorn app.main:app --reload
   # Visit http://localhost:8000/docs
   # Try /api/ocr/extract-from-upload with a drawing
   ```

3. **Create DimensionExtractor Component**
   - Display OCR results as editable table
   - Let user correct dimensions before JSON generation

4. **Connect All Components**
   - DrawingUploader → DimensionExtractor → ParameterEditor → GenerationPanel

---

## 📚 **Documentation to Review**

- Backend OCR API: `cad-backend/app/api/ocr.py`
- OCR Extractor Logic: `cad-backend/app/ai/ocr_extractor.py`
- OpenCV Scanner Reference: `cad-frontend/package/src/app/page.tsx` (your existing code)
- Frontend Components: `cad-frontend/src/components/`

---

## ⚠️ **Important Notes**

1. **OpenCV.js in Browser**
   - Your Next.js app uses `opencv-ts` which runs OpenCV in the browser
   - This is MUCH faster than sending images to backend for processing
   - Keep image processing client-side, only send final processed image to OCR

2. **OCR Accuracy**
   - Engineering drawings have specific fonts (ANSI, DIN, ISO)
   - Tesseract may need training data for technical drawings
   - Always require human verification of OCR results

3. **3D Model Verification**
   - Users MUST be able to edit dimensions after viewing 3D preview
   - Changes should trigger re-generation (not editing mesh)
   - STEP file is source of truth, not STL mesh

---

## 🚀 **Quick Start Command**

To integrate your OpenCV scanner:

```bash
# 1. Copy your scanner logic
cp cad-frontend/package/src/app/page.tsx cad-frontend/src/components/DocumentScanner.tsx

# 2. Install dependencies
cd cad-frontend
npm install opencv-ts jspdf

# 3. Integrate into main App
# Import DocumentScanner component
# Connect output to ParameterEditor

# 4. Test
npm run dev
```

Let me know which component you want me to complete first:
- A) Full DocumentScanner integration with OpenCV
- B) DimensionExtractor with editable OCR results
- C) 3D DimensionVerifier with click-to-edit
- D) Complete end-to-end workflow file

**The architecture is complete - now it's about connecting the pieces!**
