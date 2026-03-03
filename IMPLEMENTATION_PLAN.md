# COMPLETE IMPLEMENTATION RESTORATION PLAN

## What needs to be restored/fixed:

### BACKEND (cad-backend/)
1. ✅ OpenCV preprocessing (DONE - image_preprocessing.py created)
2. ⏳ Integrate preprocessing into unified API
3. ⏳ Return layout data for frontend editing
4. ⏳ Accept edited layout from frontend
5. ⏳ Generate geometry always (no blocking)

### FRONTEND (cad-frontend/)
1. ⏳ Toast notifications library (react-hot-toast)
2. ⏳ Display SSE messages as toasts instead of raw list
3. ⏳ 3D viewer component (Three.js/react-three-fiber)
4. ⏳ Layout editor for editing segments
5. ⏳ Proper button text ("Generate 3D Model" not "Agent4")
6. ⏳ STEP file download button
7. ⏳ Preprocessed image preview

## Implementation Order:

### Phase 1: Backend fixes (30 min)
- Add OpenCV to unified API ✓
- Make unified API return layout for editing
- Accept edited layout
- Always generate geometry

### Phase 2: Frontend UI (45 min)  
- Install react-hot-toast
- Update OldPipelineWorkflow to show toasts
- Add layout editor stage
- Add 3D viewer
- Fix button text
- Add download button

### Phase 3: Integration (15 min)
- Test end-to-end
- Fix any bugs
- Verify all features work

Total: ~90 minutes to full working app
