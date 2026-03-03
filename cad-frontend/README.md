# ForgeCadNeo Frontend

**React + TypeScript + Three.js visualization layer for the ForgeCadNeo CAD geometry engine.**

## ⚠️ CRITICAL ARCHITECTURE CONSTRAINT

**This frontend NEVER creates CAD geometry.**

All geometry generation happens server-side using OpenCASCADE (pythonOCC). Three.js is used ONLY for visualizing pre-generated STL meshes.

```
❌ WRONG: Three.js → Mesh → STL → STEP (mesh-based workflow)
✅ CORRECT: Backend OCCT → STEP (exact B-Rep) + STL (visualization)
```

---

## Features

- ✅ **Parameter Editor**: Manual correction of AI-extracted dimensions
- ✅ **Validation**: Pre-generation geometric checks (server-side)
- ✅ **Geometry Generation**: Trigger backend OCCT operations
- ✅ **STL Preview**: Three.js mesh visualization (approximation only)
- ✅ **File Downloads**: STEP (manufacturing) + IGES (legacy) + STL (preview)

---

## Tech Stack

- **React 18** + **TypeScript**
- **Vite** (build tooling)
- **Three.js** + **React Three Fiber** (3D visualization)
- **Axios** (API client)
- **Zustand** (state management - optional)

---

## Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

Frontend will run on `http://localhost:3000` and proxy API requests to backend at `http://localhost:8000`.

---

## Project Structure

```
src/
├── components/
│   ├── ParameterEditor.tsx     # JSON editor for part definition
│   ├── GenerationPanel.tsx     # Validation + generation controls
│   ├── STLViewer.tsx           # Three.js mesh viewer (preview only)
│   └── FileDownloader.tsx      # STEP/IGES/STL download manager
├── api/
│   └── geometry.ts             # Backend API client (axios)
├── types/
│   └── cad.ts                  # TypeScript types (match Pydantic schemas)
├── App.tsx                     # Main application component
└── main.tsx                    # Entry point
```

---

## Usage Flow

### 1. Load/Edit Part Definition

```typescript
// Example shaft with hole
const partDef: PartDefinition = {
  name: 'shaft_001',
  units: 'mm',
  features: [
    {
      type: 'revolve',
      profile: {
        points: [
          { x: 0, y: 0, z: 0 },
          { x: 25, y: 0, z: 0 },
          { x: 25, y: 0, z: 100 },
          { x: 0, y: 0, z: 100 },
        ],
        closed: true,
      },
      angle: 360,
    },
    {
      type: 'hole',
      center: { x: 0, y: 0, z: 50 },
      diameter: 10,
      hole_type: 'through',
    },
  ],
};
```

### 2. Validate (Optional Pre-Check)

```typescript
const result = await validatePart(partDef);
if (!result.valid) {
  console.error('Validation errors:', result.errors);
}
```

### 3. Generate Geometry

```typescript
const response = await generateGeometry({
  part_definition: partDef,
  export_formats: ['step', 'stl'],
  tessellation_quality: 0.1, // For STL preview (0.001 = high, 1.0 = low)
});

if (response.success) {
  // Download files
  const stepFile = response.files.step;
  const stlFile = response.files.stl;
}
```

### 4. Preview STL (Visualization Only)

```tsx
<STLViewer stlUrl={response.files.stl} showGrid={true} showAxes={true} />
```

**Note:** STL is a mesh approximation. Use STEP for manufacturing.

### 5. Download STEP for Manufacturing

```typescript
// STEP file can be imported into:
// - SolidWorks: File → Open → STEP
// - UG NX: File → Import → STEP214
// - Fusion 360: Upload → Import
// - CAM software: Direct import as B-Rep solid
```

---

## API Endpoints (Backend)

### `POST /api/geometry/validate`

Validate part definition without generating geometry.

**Request:**

```json
{
  "name": "part_001",
  "units": "mm",
  "features": [...]
}
```

**Response:**

```json
{
  "valid": true,
  "errors": [],
  "warnings": ["Thin wall detected (0.8mm)"]
}
```

### `POST /api/geometry/generate`

Generate geometry and export files.

**Request:**

```json
{
  "part_definition": { ... },
  "export_formats": ["step", "iges", "stl"],
  "tessellation_quality": 0.1
}
```

**Response:**

```json
{
  "success": true,
  "part_name": "part_001",
  "files": {
    "step": "/tmp/forgecadneo/exports/part_001.step",
    "iges": "/tmp/forgecadneo/exports/part_001.iges",
    "stl": "/tmp/forgecadneo/exports/part_001.stl"
  },
  "validation": {
    "valid": true,
    "errors": [],
    "warnings": []
  }
}
```

---

## Environment Variables

Create `.env` file:

```bash
VITE_API_BASE_URL=http://localhost:8000
```

---

## Development

```bash
# Run frontend (http://localhost:3000)
npm run dev

# Run backend (http://localhost:8000)
cd ../cad-backend
docker-compose up

# Or without Docker:
uvicorn app.main:app --reload
```

---

## Production Build

```bash
# Build static files
npm run build

# Preview production build
npm run preview

# Deploy dist/ folder to:
# - Vercel
# - Netlify
# - AWS S3 + CloudFront
# - Nginx/Apache static hosting
```

**Important:** Configure CORS on backend for production domain.

---

## Three.js / STL Viewer

### STL Loading

```typescript
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';

const loader = new STLLoader();
loader.load(stlUrl, (geometry) => {
  // Geometry is BufferGeometry (triangulated mesh)
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
});
```

### React Three Fiber

```tsx
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';

<Canvas>
  <mesh geometry={stlGeometry}>
    <meshStandardMaterial color="#4a90e2" />
  </mesh>
  <OrbitControls />
  <Grid />
</Canvas>;
```

---

## Type Safety

TypeScript types match backend Pydantic schemas:

```typescript
// Frontend (TypeScript)
interface HoleFeature {
  type: 'hole';
  center: Point3D;
  diameter: number;
  depth?: number;
  hole_type: HoleType;
}
```

```python
# Backend (Pydantic)
class HoleFeature(BaseModel):
    type: Literal["hole"] = "hole"
    center: Point3D
    diameter: float
    depth: Optional[float]
    hole_type: HoleType
```

Keep these synchronized when adding new features.

---

## Common Issues

### Backend Offline

```
Error: Network Error
Solution: Ensure backend is running on http://localhost:8000
```

### CORS Errors

```
Access to XMLHttpRequest blocked by CORS policy
Solution: Backend must allow frontend origin in CORS middleware
```

### STL Not Loading

```
Error: Failed to load STL
Solution: Check file path returned by backend, ensure file exists
```

---

## Future Enhancements

- [ ] Drawing upload (PDF/PNG → OCR → parameter extraction)
- [ ] AI integration (LLM dimension extraction)
- [ ] Real-time validation feedback (debounced API calls)
- [ ] Feature library (standard parts, fasteners)
- [ ] Multi-part assemblies
- [ ] Collaboration features (share part definitions)

---

## Contributing

When adding new features:

1. **Backend first**: Implement in `cad-backend/` with OCCT
2. **Update TypeScript types**: Keep `src/types/cad.ts` in sync
3. **Add UI controls**: Parameter inputs in `ParameterEditor.tsx`
4. **Test end-to-end**: Generate + download + import into CAD software

---

## License

Open-source (specify license)

---

**Remember:** This frontend is a thin client. All CAD intelligence lives in the backend.
