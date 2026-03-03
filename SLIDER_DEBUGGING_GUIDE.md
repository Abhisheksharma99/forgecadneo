# Slider Debugging Guide - Comprehensive Logging Added

## What Was Added

I've added **extensive logging** throughout the slider update pipeline so we can see exactly where it's failing.

### Changes Made:

1. **ParameterSliders Component** - Added logging at every step:
   - Render logging
   - Parameter initialization
   - Slider change detection
   - Input change detection
   - Commit scheduling
   - Commit execution

2. **Visual Feedback** - Added "● Updating..." indicator in the Parameters header

3. **ImageMagnifier** - Added magnifying glass zoom for reference drawing

## How to Debug

### Step 1: Open Browser Console

1. In your browser, press **F12** (or Cmd+Option+I on Mac)
2. Click the **Console** tab
3. Keep it open while testing

### Step 2: Move a Slider

1. In the application, open the "Parameters" panel (should be on the right)
2. **Move any slider**
3. **Immediately watch the console**

### Step 3: Check Console Logs

You should see logs in this exact sequence:

```javascript
// 1. Component renders
[ParameterSliders:render] parameters: 8 disabled: false

// 2. Parameters initialized
[ParameterSliders:useEffect] Initializing with parameters: [...]
[ParameterSliders:useEffect] Local values set to: {...}

// 3. When you move the slider:
[ParameterSliders:handleSliderChange] length: 100
[ParameterSliders:handleSliderChange] Pending changes: {length: 100}
[ParameterSliders:scheduleCommit] Called with pending: {length: 100}

// 4. After 500ms delay:
[ParameterSliders:scheduleCommit:timer] Committing parameter changes: {length: 100}
[handleParameterCommit] Applying parameter changes: {length: 100}
[handleParameterCommit] Session ID: xxx-xxx-xxx

// 5. API call:
[applyParameters] Sending to session: xxx params: {length: 100}

// 6. If successful:
[applyParameters] Success, new code length: 543
[handleParameterCommit] Backend response: {success: true, ...}
[ParameterSliders:scheduleCommit:timer] Commit successful

// 7. Compilation:
[handleParameterCommit] Starting OpenSCAD compilation...
[useOpenSCAD] compileScad called, code length: 543
...
```

### Step 4: Identify Where It Stops

**Check which logs you see**:

#### Scenario A: No logs at all
**Problem**: Sliders not connected or parameters empty
**Check**:
- Do you see the Parameters panel?
- Does it show any sliders?
- Look for `[ParameterSliders:render] parameters: 0` (means no parameters loaded)

#### Scenario B: Logs stop at "handleSliderChange"
**Problem**: scheduleCommit not being called
**This shouldn't happen** - contact me with logs

#### Scenario C: Logs stop at "scheduleCommit:timer"
**Problem**: onCommit callback not defined
**This shouldn't happen** - contact me with logs

#### Scenario D: Logs stop at "applyParameters"
**Problem**: API call failing
**Check**:
- Is backend running? (http://localhost:8000)
- Any CORS errors in console?
- Any network errors?

#### Scenario E: API call returns error
**Problem**: Backend issue
**Check backend terminal** for error messages

#### Scenario F: Everything logs but model doesn't update
**Problem**: Compilation or rendering issue
**Check**:
- Do you see `[useOpenSCAD] Worker output received`?
- Any WebGL errors?
- Try refreshing the page

## Visual Indicators

### "● Updating..." Text

When you move a slider, you should see:
- **Blue pulsing "● Updating..."** text appear next to "Parameters" in the header
- **Reset button starts spinning**
- After ~700ms, both disappear

If you **don't see this**:
- The slider change isn't being detected
- Check console for handleSliderChange logs

If it **gets stuck** (never disappears):
- The commit is failing
- Check console for errors

## Testing the Magnifying Glass

1. **Open the "Reference Drawing" section** (click to expand it)
2. **Hover your mouse over the drawing**
3. You should see:
   - A **circular magnifying glass** following your cursor
   - The area under the cursor **magnified 3x**
   - Blue circular border
   - Crosshair in the center
4. The magnified view should be **very clear** for reading dimensions

## Common Issues & Solutions

### Issue: Parameters panel is empty
**Cause**: Model hasn't been generated yet or parameters failed to extract

**Solution**:
1. Generate a model first (upload drawing → wait for generation)
2. Check if model code has parameter declarations at the top
3. Look for logs: `[apply-parameters] Extracted N parameters`

### Issue: Sliders visible but don't move
**Cause**: Disabled state or React issue

**Solution**:
1. Check for `disabled: true` in logs
2. Try clicking the slider thumb directly
3. Try typing in the number input box instead

### Issue: Model updates but wrong values
**Cause**: Parameter name mismatch or regex failing

**Solution**:
1. Check backend logs for "Successfully updated"
2. Check if the parameter name in the slider matches the code
3. Look for regex match failures

### Issue: CORS error persists
**Cause**: Backend not properly configured or not running

**Solution**:
1. Verify backend is running: `curl http://localhost:8000/api/hybrid/health`
2. Check backend terminal for startup errors
3. Restart backend completely

### Issue: WebGL Context Lost
**Cause**: Too many model updates

**Solution**:
1. Refresh the browser page
2. This should be fixed now with proper blob URL cleanup
3. If it persists, close GPU-intensive applications

## Backend Checks

### 1. Verify Backend is Running

```bash
curl http://localhost:8000/api/hybrid/health
```

Should return:
```json
{
  "status": "operational",
  "capabilities": {...},
  "active_sessions": 1
}
```

### 2. Check Backend Logs

In the terminal running `uvicorn`, you should see:

```
[apply-parameters] Received: {'length': 100, ...}
[apply-parameters] Extracted 8 parameters from code
[apply-parameters] Updating 'length' from 77.0 to 100 (type: number)
[apply-parameters] Found parameter line: length = 77;
[apply-parameters] ✓ Successfully updated 'length' from '77' to '100'
[apply-parameters] Applied 1/1 parameter updates
[SessionStore] Updated session xxx
```

If you see **"Session not found"**:
- Backend needs to be restarted (Session Store migration incomplete)
- OR generate a new model to create a fresh session

### 3. Test Database

```bash
cd cad-backend
sqlite3 sessions.db "SELECT session_id, created_at FROM sessions;"
```

Should show your active sessions.

## Next Steps Based on Logs

### If you see all logs up to "Commit successful"
✅ **Sliders are working!** The issue is visual/rendering
- Check if model file actually changed
- Try downloading the STL to verify

### If logs stop at API call
⚠️ **Backend issue**
- Restart backend
- Check backend terminal for errors
- Verify session exists in database

### If logs stop before "scheduleCommit:timer"
🐛 **Frontend issue**
- Hard refresh browser (Cmd+Shift+R)
- Clear cache
- Check for React errors

### If no logs at all
❌ **Parameters not loaded**
- Regenerate the model
- Check if generation succeeded
- Look for `[apply-parameters] Extracted N parameters` in backend logs

## Quick Test Script

Paste this in the browser console after moving a slider:

```javascript
// Check what's in pending changes
setTimeout(() => {
  console.log('=== SLIDER DEBUG ===');
  console.log('If you see this but no earlier logs, the slider event is not firing');
}, 600);
```

## Files with New Logging

1. `cad-frontend/src/components/modern/ParameterSliders.tsx`
   - handleSliderChange (line ~92)
   - handleInputChange (line ~80)
   - scheduleCommit (line ~61)
   - useEffect init (line ~38)
   - render (line ~33)

2. `cad-frontend/src/hooks/useOpenSCAD.ts`
   - compileScad (line ~147)
   - eventHandler (line ~35)

3. `cad-frontend/src/components/modern/ModernWorkflow.tsx`
   - handleParameterCommit (line ~267)
   - useEffect scadOutput (line ~61)

4. Backend already has comprehensive logging in `hybrid_api.py`

## Report Format

If sliders still don't work, **copy and paste your console logs** and send them in this format:

```
Browser Console Logs:
[paste everything from console here]

Backend Terminal Logs:
[paste backend logs here]

What I did:
1. Generated model
2. Opened Parameters panel
3. Moved "length" slider from 77 to 100
4. Nothing happened

Visual feedback:
- Did "Updating..." text appear? [Yes/No]
- Did reset button spin? [Yes/No]
- Did model visually change? [Yes/No]
```

This will help me identify exactly where the issue is!
