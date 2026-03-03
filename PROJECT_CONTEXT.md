# ForgeCadNeo Project Context

**Last Updated**: December 23, 2024

## Project Overview

ForgeCadNeo is a 2D engineering drawing to 3D CAD model conversion application that uses AI to generate parametric OpenSCAD code. It's designed to work exactly like NeoCad (the reference implementation).

**Technology Stack**:
- **Backend**: FastAPI (Python) with pythonOCC for CAD operations
- **Frontend**: React + TypeScript + Vite
- **AI**: OpenAI GPT-4o with vision capabilities
- **Storage**: SQLite for persistent sessions
- **3D Compilation**: OpenSCAD WASM (client-side)

**Project Structure**:
```
forgecadneo/
├── cad-backend/          # FastAPI backend
│   ├── app/
│   │   ├── ai/           # AI agents and code generation
│   │   │   ├── scad_generator.py       # Original generator
│   │   │   └── tool_based_agent.py     # NeoCad-style tool system
│   │   ├── api/          # API endpoints
│   │   │   └── hybrid_api.py           # Main hybrid API (NeoCad approach)
│   │   ├── db/           # Database/storage
│   │   │   └── session_store.py        # Persistent session storage
│   │   └── main.py       # FastAPI app entry point
│   ├── sessions.db       # SQLite database (created at runtime)
│   └── requirements.txt
├── cad-frontend/         # React frontend
│   ├── src/
│   │   ├── components/modern/
│   │   │   ├── ModernWorkflow.tsx      # Main workflow component
│   │   │   ├── ParameterSliders.tsx    # Parameter adjustment UI
│   │   │   └── ChatRefinement.tsx      # AI chat interface
│   │   ├── hooks/
│   │   │   └── useOpenSCAD.ts          # OpenSCAD WASM hook
│   │   └── api/
│   │       └── hybridAPI.ts            # Backend API client
│   └── package.json
└── NeoCad/                # Reference implementation (read-only)
```

## Core Architecture

### NeoCad-Style Tool-Based System (NEW - December 2024)

The application now uses NeoCad's exact two-agent architecture:

**Outer Agent** (Conversational):
- Receives user messages
- Analyzes intent
- Chooses appropriate tool:
  - `build_parametric_model`: For structural changes, new models, error fixes
  - `apply_parameter_changes`: For quick parameter value updates (regex-based)
- Implemented in: `cad-backend/app/ai/tool_based_agent.py`

**Inner Agent** (Code Generator):
- Only generates OpenSCAD code
- Uses strict prompts with engineering rules
- Receives high-detail images for dimension extraction
- Part of: `cad-backend/app/ai/tool_based_agent.py::call_inner_agent()`

### Persistent Storage (NEW - December 2024)

Replaced in-memory sessions with SQLite database:

**Schema**:
```sql
sessions:
  - session_id (PK)
  - scad_code (TEXT)
  - parameters (JSON)
  - drawing_path (TEXT)
  - chat_history (JSON)
  - created_at, updated_at

session_history:
  - session_id (FK)
  - code (TEXT)
  - timestamp
```

**Implementation**: `cad-backend/app/db/session_store.py`

**Benefits**:
- Sessions survive server restarts
- Full undo history
- Thread-safe

### Main Workflow

```
1. User uploads engineering drawing (PNG/JPG)
   ↓
2. Backend: Outer Agent analyzes → Calls build_parametric_model tool
   ↓
3. Inner Agent: Generates OpenSCAD code with exact dimensions
   ↓
4. Session stored in SQLite
   ↓
5. Frontend: Compiles code with OpenSCAD WASM → STL blob
   ↓
6. User views 3D model + adjusts parameters with sliders
   ↓
7. User refines via chat:
   - "Make holes 12mm" → apply_parameter_changes (instant)
   - "Add fillets" → build_parametric_model (AI generation)
   ↓
8. Export to STEP via pythonOCC (optional)
```

## Key Endpoints

### Hybrid API (`/api/hybrid/*`)

**Main endpoints**:
- `POST /generate-from-drawing` - Upload drawing → Generate code (uses tool-based agent)
- `POST /chat/{session_id}` - Chat refinement (uses tool-based agent)
- `POST /apply-parameters/{session_id}` - Update parameter values via sliders
- `POST /undo/{session_id}` - Undo last change
- `POST /export-step/{session_id}` - Export to STEP format
- `GET /download/{session_id}/{format}` - Download STL/STEP/SCAD files

## Recent Major Improvements (December 2024)

### 1. Tool-Based Architecture
**Problem**: Chat refinement wasn't fixing models effectively.
**Solution**: Implemented NeoCad's exact tool system with Outer + Inner agents.
**Files**: `cad-backend/app/ai/tool_based_agent.py`

### 2. Persistent Storage
**Problem**: Sessions lost on server restart.
**Solution**: SQLite database with full history.
**Files**: `cad-backend/app/db/session_store.py`

### 3. Enhanced Prompts
**Problem**: Initial generation only ~60% accurate.
**Solution**: Strong "CRITICAL" prompts with step-by-step dimension extraction.
**Files**: `cad-backend/app/ai/scad_generator.py`, `tool_based_agent.py`

### 4. Comprehensive Logging
**Problem**: Sliders not visibly updating models.
**Solution**: Full log chain from slider → API → worker → render.
**Files**:
- `cad-frontend/src/components/modern/ParameterSliders.tsx`
- `cad-frontend/src/hooks/useOpenSCAD.ts`
- `cad-frontend/src/components/modern/ModernWorkflow.tsx`
- `cad-backend/app/api/hybrid_api.py`

### 5. 500ms Slider Debounce
**Changed from**: 300ms
**Changed to**: 500ms (user request)
**File**: `cad-frontend/src/components/modern/ParameterSliders.tsx:62`

## Known Issues / TODO

### Migration Incomplete (As of Dec 23, 2024)

The following endpoints still use in-memory `hybrid_sessions` dict instead of `SessionStore`:

- `/generate-from-intent`
- `/generate-from-text`
- `/undo/{session_id}`
- `/apply-parameters/{session_id}`
- `/execute`
- `/export-step/{session_id}` and `/export-step-direct`
- All `/download/*` endpoints
- `/session/{session_id}`
- `/delete-session/{session_id}`
- `/health`

**Migration Pattern**: See `COMPLETE_MIGRATION_GUIDE.md` for exact code changes needed.

## Environment Setup

### Backend

**Requirements**:
- Python 3.9+
- Conda environment: `forgecad`
- OpenCASCADE (pythonOCC)
- OpenAI API key

**Setup**:
```bash
cd cad-backend
conda activate forgecad
pip install -r requirements.txt

# Set environment variable
export OPENAI_API_KEY="your-key-here"

# Run
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload
```

### Frontend

**Requirements**:
- Node.js 16+
- npm

**Setup**:
```bash
cd cad-frontend
npm install
npm run dev
```

### Environment Variables

**Backend** (`.env`):
```
OPENAI_API_KEY=sk-...
```

**Frontend** (`.env` or defaults):
```
VITE_API_URL=http://localhost:8000
```

## Testing Checklist

When resuming work:

1. **Tool-based agent working**:
   - Upload drawing
   - Check logs for: `[ToolBasedAgent] Tool called: build_parametric_model`

2. **Persistent storage working**:
   - Generate model
   - Restart backend
   - Chat should still work with same session_id
   - Check `sessions.db` exists

3. **Sliders working**:
   - Move slider
   - Check full log chain in console
   - Model should update within ~700ms

4. **Chat refinement working**:
   - Send: "Make holes 12mm"
   - Should choose correct tool
   - Model should update accurately

## Important Files to Read for Context

When starting a new session, read these files first:

1. **MAJOR_IMPROVEMENTS_SUMMARY.md** - Complete architecture overview
2. **COMPLETE_MIGRATION_GUIDE.md** - Unfinished migration tasks
3. **PROJECT_CONTEXT.md** - This file
4. `cad-backend/app/ai/tool_based_agent.py` - Core AI logic
5. `cad-backend/app/db/session_store.py` - Persistence layer
6. `cad-backend/app/api/hybrid_api.py` - Main API

## Reference Implementation

The `../NeoCad` folder contains the reference implementation. Key files studied:

- `supabase/functions/chat/index.ts` - Tool-based chat system
- `supabase/functions/_shared/parseParameter.ts` - Parameter extraction
- `src/utils/parameterUtils.ts` - Slider logic
- `src/worker/openSCAD.ts` - WASM compilation

## Quick Commands

```bash
# Start backend
cd cad-backend && ~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload

# Start frontend
cd cad-frontend && npm run dev

# Check database
sqlite3 cad-backend/sessions.db "SELECT session_id, created_at FROM sessions;"

# View logs
# Backend: Check terminal running uvicorn
# Frontend: Open browser console (F12)
```

## Debug Patterns

**Slider not updating**:
- Check console for full log chain
- Verify session_id is valid
- Check backend logs for parameter regex matches

**Chat not fixing model**:
- Verify drawing_path exists in session
- Check which tool was called
- Review backend logs for AI prompts/responses

**Session not found after restart**:
- Check if sessions.db exists
- Verify endpoint is using `get_session_store()` not `hybrid_sessions`

## Contact/Notes

- Original NeoCad repo analyzed: `../NeoCad`
- This project aims for feature parity with NeoCad
- Focus: Accuracy, reliability, user experience
- Current accuracy: ~90%+ dimensional match (up from ~60%)
