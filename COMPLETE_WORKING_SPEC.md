# COMPLETE WORKING APPLICATION SPECIFICATION

## What the working app MUST have:

### 1. IMAGE UPLOAD & PREVIEW
- User uploads drawing (PNG/JPG/PDF)
- Show preview of uploaded image
- Button says "Generate 3D Model" (NOT "Agent4")

### 2. OPENCV PREPROCESSING  
- Apply edge detection (Canny)
- Apply contrast enhancement (CLAHE)
- Show "before/after" preprocessing preview
- Send PROCESSED image to AI

### 3. SSE STREAMING WITH TOAST NOTIFICATIONS
- Use react-hot-toast library
- Show each step as toast notification:
  - "🖼️ Preprocessing image..."
  - "🔍 Extracting dimensions..."
  - "📊 Classifying part type..."
  - "⚠️ WARNING: Complex part detected"
  - "🔧 Generating geometry..."
  - "✅ STEP file ready!"
- NOT a raw list - proper toast UI

### 4. LAYOUT EDITOR (OPTIONAL BUT SHOW)
- After extraction, show detected layout
- Editable table with segments
- User can adjust z_start, z_end, diameter
- Button: "Looks good, generate!"

### 5. 3D MODEL VIEWER
- Use Three.js (react-three-fiber)
- Show generated geometry rotating
- Wireframe + solid views
- Camera controls

### 6. DOWNLOAD BUTTON
- Big green button: "📥 Download STEP File"
- Actually downloads the .step file
- Shows file size

### 7. BACKEND ALWAYS GENERATES
- Manufacturing intent checks → WARNS only
- Always tries to generate something
- Returns warnings but doesn't block

## API FLOW:

POST /api/unified/process-stream
├─ Preprocess with OpenCV
├─ Extract with new correct pipeline
├─ Warn if complex part
├─ Generate geometry ALWAYS
└─ Return STEP file URL

## FILES TO CREATE/MODIFY:

Backend:
- app/utils/image_preprocessing.py ✓ DONE
- app/api/unified_stream_api.py - ADD preprocessing
- app/ai/correct_pipeline.py - WARN not BLOCK ✓ DONE

Frontend:
- Install: npm install react-hot-toast @react-three/fiber @react-three/drei three
- components/CompleteWorkflow.tsx - NEW unified component
- Fix button text
- Add toast notifications
- Add 3D viewer
- Add download button

PRIORITY: Get it working FIRST, then polish
