# Complete Migration Guide - Finish Persistent Storage Integration

## What's Done ✅

1. ✅ Tool-based architecture implemented
2. ✅ SessionStore database created
3. ✅ Initial generation endpoint migrated
4. ✅ Chat refinement endpoint migrated
5. ✅ Slider updates with comprehensive logging
6. ✅ 500ms debounce as requested

## What Needs Completion

The following endpoints still use the old `hybrid_sessions` dict and need to be migrated to `SessionStore`. This is simple find-and-replace work.

### Pattern to Follow:

**Before**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

session = hybrid_sessions[session_id]
# ... use session ...
```

**After**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

# ... use session ...
```

**For updates**:
```python
# Before
session["scad_code"] = new_code
session["parameters"] = new_params

# After
store.update_session(
    session_id=session_id,
    scad_code=new_code,
    parameters=new_params
)
```

## Endpoints to Migrate

### 1. `/generate-from-intent` (Line ~121-180)

**Current**:
```python
hybrid_sessions[session_id] = {
    "intent": intent,
    "scad_code": scad_code,
    "parameters": parameters,
    "created_at": datetime.now().isoformat()
}
```

**Fix**:
```python
store = get_session_store()
store.create_session(
    session_id=session_id,
    scad_code=scad_code,
    parameters=parameters,
    intent=intent,
    description="Generated from intent JSON"
)
```

### 2. `/generate-from-text` (Line ~186-239)

**Current**:
```python
hybrid_sessions[session_id] = {
    "description": description,
    "scad_code": scad_code,
    "parameters": parameters,
    "created_at": datetime.now().isoformat()
}
```

**Fix**:
```python
store = get_session_store()
store.create_session(
    session_id=session_id,
    scad_code=scad_code,
    parameters=parameters,
    description=description
)
```

### 3. `/undo/{session_id}` (Line ~354-370)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

session = hybrid_sessions[session_id]
code_history = session.get("code_history", [])

if not code_history:
    raise HTTPException(400, "Nothing to undo")

previous_code = code_history.pop()
session["scad_code"] = previous_code
session["code_history"] = code_history
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

# Pop from history table
previous_code = store.pop_history(session_id)

if not previous_code:
    raise HTTPException(400, "Nothing to undo")

# Update session
store.update_session(
    session_id=session_id,
    scad_code=previous_code
)
```

### 4. `/apply-parameters/{session_id}` (Line ~373-466)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

session = hybrid_sessions[session_id]
current_code = session["scad_code"]

# ... update code ...

session["scad_code"] = new_code
session["parameters"] = new_parameters
session["updated_at"] = datetime.now().isoformat()
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

current_code = session["scad_code"]

# ... update code ...

store.update_session(
    session_id=session_id,
    scad_code=new_code,
    parameters=new_parameters
)
```

### 5. `/execute` (Line ~472-518)

**Current**:
```python
hybrid_sessions[session_id] = {
    "scad_code": code,
    "stl_path": stl_path,
    "created_at": datetime.now().isoformat()
}
```

**Fix**:
```python
store = get_session_store()
store.create_session(
    session_id=session_id,
    scad_code=code,
    parameters=[],
    description="Direct code execution"
)
store.update_session(
    session_id=session_id,
    stl_path=stl_path
)
```

### 6. `/export-step/{session_id}` (Line ~524-574)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, f"Session not found...")

session = hybrid_sessions[session_id]

# ... export ...

session["step_path"] = step_path
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, f"Session not found...")

# ... export ...

store.update_session(
    session_id=session_id,
    step_path=step_path
)
```

### 7. `/export-step-direct` (Line ~576-611)

**Current**:
```python
session_id = str(uuid.uuid4())
hybrid_sessions[session_id] = {
    "scad_code": scad_code,
    "step_path": step_path,
    "created_at": datetime.now().isoformat()
}
```

**Fix**:
```python
session_id = str(uuid.uuid4())
store = get_session_store()
store.create_session(
    session_id=session_id,
    scad_code=scad_code,
    parameters=[],
    description="Direct STEP export"
)
store.update_session(
    session_id=session_id,
    step_path=step_path
)
```

### 8. `/download/{session_id}/stl` (Line ~617-632)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

stl_path = hybrid_sessions[session_id].get("stl_path")
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

stl_path = session.get("stl_path")
```

### 9. `/download/{session_id}/step` (Line ~634-649)

Same pattern as STL download above.

### 10. `/download/{session_id}/scad` (Line ~651-666)

Same pattern as above.

### 11. `/session/{session_id}` (Line ~672-687)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

session = hybrid_sessions[session_id]
return {
    "session_id": session_id,
    "scad_code": session.get("scad_code"),
    # ...
}
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

return {
    "session_id": session["session_id"],
    "scad_code": session["scad_code"],
    "parameters": session["parameters"],
    "has_stl": session.get("stl_path") is not None,
    "has_step": session.get("step_path") is not None,
    "created_at": session["created_at"],
    "updated_at": session.get("updated_at")
}
```

### 12. `/delete-session/{session_id}` (Line ~690-710)

**Current**:
```python
if session_id not in hybrid_sessions:
    raise HTTPException(404, "Session not found")

session = hybrid_sessions[session_id]

# Cleanup files
for key in ["stl_path", "step_path", "drawing_path"]:
    path = session.get(key)
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except:
            pass

del hybrid_sessions[session_id]
```

**Fix**:
```python
store = get_session_store()
session = store.get_session(session_id)

if not session:
    raise HTTPException(404, "Session not found")

# Cleanup files
for key in ["stl_path", "step_path", "drawing_path"]:
    path = session.get(key)
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except:
            pass

store.delete_session(session_id)
```

### 13. `/health` (Line ~716-751)

**Current**:
```python
"active_sessions": len(hybrid_sessions),
```

**Fix**:
```python
"active_sessions": len(store.list_sessions(limit=1000)),
```

## Quick Migration Script

Run this to help with the migration:

```bash
cd cad-backend/app/api

# Backup first!
cp hybrid_api.py hybrid_api.py.backup

# Now manually apply the changes above
# Or use a text editor to find and replace patterns
```

## Testing After Migration

1. Start the server
2. Upload a drawing - check logs for:
   ```
   [SessionStore] Database initialized at sessions.db
   [SessionStore] Created session xxx
   ```
3. Move sliders - should work
4. Chat with AI - should work
5. Stop and restart server
6. Try to continue chat with same session - should work!
7. Check that `sessions.db` file exists in project root

## Verification Checklist

After migration, test each endpoint:

- [ ] POST /generate-from-drawing
- [ ] POST /generate-from-intent
- [ ] POST /generate-from-text
- [ ] POST /chat/{session_id}
- [ ] POST /undo/{session_id}
- [ ] POST /apply-parameters/{session_id}
- [ ] POST /execute
- [ ] POST /export-step/{session_id}
- [ ] POST /export-step-direct
- [ ] GET /download/{session_id}/stl
- [ ] GET /download/{session_id}/step
- [ ] GET /download/{session_id}/scad
- [ ] GET /session/{session_id}
- [ ] DELETE /session/{session_id}
- [ ] GET /health

## Database Location

The SQLite database will be created at:
```
/Users/abhisheksharma/work/forgecadneo/cad-backend/sessions.db
```

You can inspect it with:
```bash
cd cad-backend
sqlite3 sessions.db
.tables
.schema sessions
.schema session_history
SELECT session_id, created_at FROM sessions;
.quit
```

## Summary

Once these 13 endpoints are migrated, you'll have:
- ✅ Complete tool-based architecture
- ✅ Full persistent storage
- ✅ Sessions that survive restarts
- ✅ Complete undo history
- ✅ Intelligent AI that chooses the right tool
- ✅ Working sliders with full visibility
- ✅ Chat refinement that actually fixes models

The application will work exactly like NeoCad!
