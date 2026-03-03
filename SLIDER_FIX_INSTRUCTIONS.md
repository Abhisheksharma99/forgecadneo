# Slider Fix Instructions - December 23, 2024

## What Was Fixed

### 1. **Backend - apply-parameters endpoint**
**Problem**: The endpoint was still using the old `hybrid_sessions` in-memory dict, but sessions are now created with `SessionStore` database.

**Fix Applied**:
- Changed from `hybrid_sessions[session_id]` to `store.get_session(session_id)`
- Changed from updating dict to `store.update_session()`
- File: `cad-backend/app/api/hybrid_api.py` lines 409-531

### 2. **Frontend - WebGL Context Loss**
**Problem**: Too many blob URLs being created/destroyed rapidly caused WebGL to crash.

**Fix Applied**:
- Revoke old blob URL BEFORE creating new one
- Better cleanup management
- File: `cad-frontend/src/components/modern/ModernWorkflow.tsx` lines 58-80

### 3. **CORS Error (Side Effect)**
The CORS error was actually caused by the 500 error from the backend. Now that the backend is fixed, CORS should work fine.

## How to Test

### Step 1: Restart Backend

**IMPORTANT**: You MUST restart the backend for changes to take effect!

```bash
# Stop the current backend (Ctrl+C in the terminal running uvicorn)

# Then restart it:
cd cad-backend
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload
```

You should see:
```
INFO:     Will watch for changes in these directories: ['/Users/abhisheksharma/work/forgecadneo/cad-backend']
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Application startup complete.
```

### Step 2: Refresh Frontend

In your browser:
1. Press `Cmd+Shift+R` (Mac) or `Ctrl+Shift+R` (Windows) to hard refresh
2. Or just reload the page

### Step 3: Test Slider Updates

1. **Upload a drawing** or use an existing session
2. **Open browser console** (F12 → Console tab)
3. **Move a slider**
4. **Watch the logs**:

You should see (in order):
```
[ParameterSliders] Committing parameter changes: {length: 150}
[handleParameterCommit] Applying parameter changes: {length: 150}
[handleParameterCommit] Session ID: xxx
[applyParameters] Sending to session: xxx params: {length: 150}
[applyParameters] Success, new code length: 543
[handleParameterCommit] Backend response: {success: true, ...}
[handleParameterCommit] Starting OpenSCAD compilation...
[useOpenSCAD] compileScad called, code length: 543
[useOpenSCAD] Sending message to worker: PREVIEW
[useOpenSCAD] Worker message received: {type: "preview"}
[useOpenSCAD] Worker output received, size: 12548 bytes
[useOpenSCAD] Created blob, size: 12548
[useEffect:scadOutput] New OpenSCAD output received
[useEffect:scadOutput] Created new blob URL: blob:...
[handleParameterCommit] Compilation completed!
```

5. **Verify the 3D model updates** within ~700ms

### Step 4: Verify No Errors

You should **NOT** see:
- ❌ CORS errors
- ❌ 500 Internal Server Error
- ❌ "Session not found" errors
- ❌ "THREE.WebGLRenderer: Context Lost" errors

## Expected Behavior

**When you move a slider**:
1. Wait 500ms (debounce)
2. Frontend calls `/api/hybrid/apply-parameters`
3. Backend updates code with new parameter values
4. Backend saves to database
5. Frontend receives updated code
6. Frontend recompiles with OpenSCAD WASM (~200ms)
7. New STL blob created
8. 3D viewer updates
9. **Total time: ~700ms**

## Backend Logs to Check

In the terminal running uvicorn, you should see:

```
[apply-parameters] Received: {'length': 150, 'width': 80, ...}
[apply-parameters] Current code length: 543
[apply-parameters] Extracted 8 parameters from code
[apply-parameters] Updating 'length' from 100.0 to 150 (type: number)
[apply-parameters] Found parameter line: length = 100;
[apply-parameters] ✓ Successfully updated 'length' from '100' to '150'
[apply-parameters] Applied 1/1 parameter updates
[apply-parameters] Success - new code length: 543
[apply-parameters] Session updated in database
[SessionStore] Updated session xxx: ['scad_code', 'parameters']
```

## Troubleshooting

### Issue: Still getting "Session not found"

**Cause**: Backend didn't restart or changes didn't apply

**Solution**:
```bash
# Hard stop the backend
pkill -9 uvicorn

# Restart
cd cad-backend
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload
```

### Issue: Still getting CORS errors

**Cause**: The backend is throwing a different 500 error

**Solution**:
1. Check backend logs for the actual error
2. Share the error message for debugging

### Issue: Model still not updating

**Cause**: Frontend cache or React state issue

**Solution**:
1. Hard refresh browser: `Cmd+Shift+R`
2. Clear browser cache
3. Restart frontend:
   ```bash
   # Stop frontend (Ctrl+C)
   cd cad-frontend
   rm -rf .vite  # Clear Vite cache
   npm run dev
   ```

### Issue: "THREE.WebGLRenderer: Context Lost" still appears

**Cause**: Too many models loaded or GPU memory issue

**Solution**:
1. Refresh the page
2. If it persists, close other GPU-intensive applications
3. Try a different browser

## Verification Checklist

After restarting:

- [ ] Backend started without errors
- [ ] Frontend loaded without errors
- [ ] Can upload drawing and generate model
- [ ] Moving slider shows full log chain in console
- [ ] Model visually updates within ~1 second
- [ ] No CORS errors
- [ ] No "Session not found" errors
- [ ] No WebGL context loss

## What's Different Now

**Before**:
- Session in memory → not in database
- apply-parameters looks in memory → 404 error
- CORS error (side effect)
- Sliders do nothing

**After**:
- Session in database
- apply-parameters looks in database → finds session
- Updates code → saves to database
- Frontend recompiles → model updates
- **Sliders work!**

## Next Steps

Once sliders are working:

1. **Test chat refinement** - verify it's also working now
2. **Test server restart** - generate model, restart backend, verify session persists
3. **Complete remaining migrations** - see `COMPLETE_MIGRATION_GUIDE.md`

## Quick Test Script

Copy/paste this into your browser console after moving a slider:

```javascript
// Check if last request succeeded
fetch('http://localhost:8000/api/hybrid/health')
  .then(r => r.json())
  .then(d => console.log('Backend health:', d))
  .catch(e => console.error('Backend unreachable:', e));
```

Should output:
```
Backend health: {status: "operational", capabilities: {...}, active_sessions: 1}
```
