# Quick Start Guide 🚀

## Getting Started with the New UI

### 1. Install Dependencies (if not already done)
```bash
cd cad-frontend
npm install
```

### 2. Start the Development Server
```bash
# Terminal 1: Start Backend
cd cad-backend
~/miniconda3/envs/forgecad/bin/python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2: Start Frontend
cd cad-frontend
npm run dev
```

### 3. Open in Browser
Navigate to: `http://localhost:5173`

---

## Using the New UI

### Step 1: Upload Drawing
1. Drag and drop your engineering drawing (PNG/JPG)
2. Or click **"Choose File"** to browse
3. Watch the animated upload zone respond to your actions
4. See instant preview of original and processed images

### Step 2: Crop Views
1. Draw bounding boxes around each engineering view
2. Label each view (Front, Top, Side, etc.)
3. Click **"Confirm Views"** when done
4. Watch the smooth transition to next step

### Step 3: Review Dimensions
1. See dimension count per view in beautiful cards
2. Review extracted dimensions
3. Click **"Continue to 3D Generation"** with animated button

### Step 4-5: Watch the Magic
1. See animated "Interpreting..." screen with brain icon
2. Watch "Generating 3D..." with spinning box
3. Progress bar updates automatically
4. All smooth animations guide you through

### Step 6: Preview Model
1. View your 3D model in the interactive viewer
2. Rotate and zoom
3. Click **"Export Model"** when ready

### Step 7: Download
1. Celebrate with success animation! 🎉
2. Download STEP, IGES, or STL formats
3. Click **"Start New Project"** to begin again

---

## New UI Features to Try

### Progress Tracking
- ✅ Always-visible progress bar at top
- ✅ See where you are in the 7-step journey
- ✅ Completed steps show green checkmarks

### Animations
- ✅ Smooth page transitions
- ✅ Button hover effects (scale up)
- ✅ Button click effects (scale down)
- ✅ Loading spinners
- ✅ Success celebrations

### Toast Notifications
- ✅ Success messages (green)
- ✅ Error messages (red)
- ✅ Info messages (blue)
- ✅ Auto-dismiss after 4 seconds

### Error Handling
- ✅ Clear error messages in styled alerts
- ✅ Red borders and icons
- ✅ Helpful error descriptions

---

## Customization

### Change Color Theme
Edit `/src/components/ui/Button.tsx` variants:
```tsx
const variantClasses = {
  primary: 'bg-gradient-to-r from-blue-600 to-purple-600 ...',
  // Change to your colors!
};
```

### Adjust Animations
Edit animation speeds in components:
```tsx
transition={{ duration: 0.3 }} // Make slower: 0.5, faster: 0.1
```

### Modify Progress Steps
Edit `/src/components/modern/ModernWorkflow.tsx`:
```tsx
const workflowSteps = [
  { number: 1, title: 'Upload', description: 'Scan drawing' },
  // Add/modify steps here
];
```

---

## Troubleshooting

### Frontend won't start
```bash
# Clear node_modules and reinstall
rm -rf node_modules package-lock.json
npm install
npm run dev
```

### Build errors
```bash
# Check TypeScript
npm run build

# If errors, check:
# - All imports are correct
# - No missing dependencies
# - TypeScript types match
```

### Animations not working
- Ensure `framer-motion` is installed
- Check browser console for errors
- Try clearing browser cache

### Icons not showing
- Ensure `lucide-react` is installed
- Check import paths
- Verify icon names are correct

---

## File Structure

```
cad-frontend/
├── src/
│   ├── store/
│   │   └── workflowStore.ts          # Zustand state
│   ├── components/
│   │   ├── ui/
│   │   │   ├── StepProgress.tsx      # Progress indicator
│   │   │   ├── Button.tsx            # Reusable button
│   │   │   └── Card.tsx              # Reusable card
│   │   ├── modern/
│   │   │   ├── ModernWorkflow.tsx    # Main workflow
│   │   │   └── ModernDrawingUploader.tsx  # Upload component
│   │   ├── ManualViewCropper.tsx     # Crop tool (existing)
│   │   └── STLViewer.tsx             # 3D viewer (existing)
│   ├── api/
│   │   └── correctFlowAPI.ts         # API client
│   └── App.tsx                        # Entry point
└── package.json
```

---

## Key Components

### workflowStore.ts
- Manages all workflow state
- Actions for updating state
- Type-safe with TypeScript

### ModernWorkflow.tsx
- Main workflow orchestrator
- Handles all 7 steps
- Integrates all components

### StepProgress.tsx
- Animated progress indicator
- Shows all steps
- Updates in real-time

### Button.tsx
- Reusable button component
- 5 variants, 3 sizes
- Icon support, loading states

---

## Environment Variables

Create `.env` in cad-backend:
```env
OPENAI_API_KEY=your_key_here
ENABLE_AI_VISION=true
```

---

## Tips for Best Experience

1. **Use Chrome/Edge** for best performance
2. **Upload clear drawings** for better results
3. **Label views correctly** for accurate 3D generation
4. **Wait for animations** to complete before clicking
5. **Watch toast notifications** for feedback

---

## What's Different?

### Old UI → New UI

| Feature | Before | After |
|---------|--------|-------|
| Upload | Basic form | Drag & drop with animations |
| Progress | Text only | Visual progress bar |
| Buttons | Plain | Gradients with hover effects |
| Loading | No feedback | Spinners + messages |
| Success | Plain text | Celebration animation |
| Navigation | Confusing | Clear, guided workflow |
| Design | Basic white | Gradient theme |

---

## Next Steps

1. **Try it out!** Upload a drawing and go through the workflow
2. **Customize** the colors and animations to your liking
3. **Share feedback** on what you love or want changed
4. **Explore** the code to see how it all works

---

## Support

Having issues? Check:
1. [UI_REVAMP_SUMMARY.md](UI_REVAMP_SUMMARY.md) - Full feature list
2. [BEFORE_AFTER_COMPARISON.md](BEFORE_AFTER_COMPARISON.md) - Visual comparison
3. Console logs in browser dev tools
4. Backend logs in terminal

---

**Enjoy the new UI! 🎉**

Made with ❤️ using React, TypeScript, Tailwind CSS, Framer Motion, and Zustand.
