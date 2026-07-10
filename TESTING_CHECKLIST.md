# ForgeCadNeo — E2E Manual Testing Checklist (P8.3)

**Covers:** Stage 1 (3D→2D drawing engine + forward viewer), Stage 2 (flip mode), Stage 3 (free-model routing, flag-gated), and runtime-QA flags from prior performance waves.

---

## How to run locally

```bash
# 1. Backend (conda env — do NOT use a venv)
conda activate forgecad
cd cad-backend
uvicorn app.main:app --reload --port 8000

# 2. Frontend
cd cad-frontend
npm run dev          # http://localhost:5173

# 3. Optional — full docker-compose (2-worker + redis)
docker compose -f docker-compose.yml up --build
# Backend available at http://localhost:8000
```

Smoke-test the drawing engine before the full checklist:
```bash
conda run -n forgecad python -c "from app.core.drawing import projector; print('OK')"
```

---

## Env flags to configure for specific sections

| Flag | Default | What it tests |
|---|---|---|
| `ENABLE_FREE_MODELS=1` | off | Stage 3: free-model routing + Free badge in model dropdown |
| `FREE_MODEL_ROUTING=1` | off | Stage 3: enables the model_router fallback chain |
| `REDIS_URL=redis://localhost:6379` | unset (memory://) | Rate-limit sharing across 2 workers |
| `REUSE_WASM_INSTANCE` | true | WASM instance reuse kill-switch (in `src/worker/openSCAD.ts`) |

---

## Stage 1 — 3D→2D Drawing Engine + Forward Viewer

### 1.1 Prompt → 3D → 2D Drawing (happy path)

- [ ] **Steps:** Open `/create`. Enter a prompt (e.g. "a box 40mm × 30mm × 20mm with a 10mm hole through the top"). Generate the 3D model. Wait for the STL viewer to appear. In the export row, click the split button labelled **"2D Drawing"**.
  - **Expected:** A progress indicator with label "3D → 2D" appears. After a few seconds the DrawingViewer replaces the STL viewer. Three orthographic views (front, top, right) and an isometric corner view are visible on an A4 sheet with a title block.

### 1.2 Layer toggles

- [ ] **Steps:** With the DrawingViewer open, locate the layer panel (or toolbar). Toggle **"Hidden lines"** off, then on.
  - **Expected:** Dashed hidden-edge lines disappear and reappear. No page reload or re-generation occurs.
- [ ] **Steps:** Toggle **"Dimensions"** off, then on.
  - **Expected:** Dimension lines and callout text disappear and reappear without re-generation.

### 1.3 SVG download

- [ ] **Steps:** Click **"Download SVG"** in the DrawingViewer.
  - **Expected:** A `.svg` file downloads. Open it in a browser — the sheet, views, dimensions, and title block render correctly. File is not empty or corrupt.

### 1.4 DXF download

- [ ] **Steps:** Click **"Download DXF"** in the DrawingViewer.
  - **Expected:** A `.dxf` file downloads. Open in a DXF viewer (e.g. LibreCAD or an online viewer). Layers `VISIBLE`, `HIDDEN`, `DIM`, `TITLE` are present. No corrupt geometry.

### 1.5 Print to PDF

- [ ] **Steps:** Click **"Print"** (or **"Export PDF"**) in the DrawingViewer.
  - **Expected:** Browser print dialog opens with the SVG sheet pre-framed. Print to PDF produces a readable A4 document.

### 1.6 Options popover — regenerate

- [ ] **Steps:** Click the split-button arrow (not the main "2D Drawing" label) to open the options popover. Change the sheet size from **A4** to **A3** (or toggle a view on/off). Then click **"Generate Drawing"** from within the popover.
  - **Expected:** A new drawing is generated using the updated options. The sheet size changes visibly. The old drawing is replaced.

### 1.7 Works at 0 credits (free endpoint)

- [ ] **Steps:** Reduce the test account to 0 credits (admin panel or direct DB). Generate a 3D model normally (should be blocked by credit check — that's expected). Now navigate to a session that already has an STL result and attempt a 2D Drawing export.
  - **Expected:** The "2D Drawing" button is available and not gated by a credit modal. The drawing generates successfully. No "Insufficient credits" error appears.
  - **Note:** If the session has no existing STL, compile one first with credits on a separate account, then switch to the 0-credit account and load that session.

### 1.8 Rate limit — 11th drawing in one minute → 429 toast

- [ ] **Steps:** Using a script or rapid manual clicks, trigger `POST /api/drawings/generate` 10 times within a 60-second window. Send an 11th request before the minute resets.
  - **Expected:** The 11th request returns HTTP 429. The frontend shows a toast notification (red/warning style) indicating the rate limit has been hit. No uncaught error in the console.
  - **Curl example (adjust the STL path and token):**
    ```bash
    for i in $(seq 1 11); do
      curl -s -o /dev/null -w "%{http_code}\n" \
        -H "Authorization: Bearer <token>" \
        -F "file=@test_box.stl" \
        http://localhost:8000/api/drawings/generate
    done
    ```

### 1.9 Legacy DXF button relabelled

- [ ] **Steps:** With any session open, locate the export row beneath the 3D viewer. Find the flat-outline DXF export option.
  - **Expected:** It is labelled **"Flat outline (DXF)"** (or similar), not the generic "DXF" — distinguishing it from the new multi-view engineering DXF.

---

## Stage 2 — Flip Mode

### 2.1 Upload STEP in DraftingWorkspace → sheet

- [ ] **Steps:** Set `?mode=draft` in the URL or use the FlipToggle to enter draft mode. Navigate to `/create`. Click **"Upload a model"**. Upload a `.step` or `.stp` file (any standard STEP model).
  - **Expected:** The file is accepted. Options panel appears. Click "Generate Drawing". A dimensioned engineering sheet is returned via DrawingViewer. BREP-quality edges are present (clean arcs, not faceted polygons).

### 2.2 Upload STL in DraftingWorkspace → mesh warning shown

- [ ] **Steps:** In the DraftingWorkspace, upload an `.stl` file.
  - **Expected:** A warning/notice appears informing the user that STL-sourced drawings may show faceted curves and that circle dimensions may be omitted or approximate. The drawing still generates (does not hard-fail). Edges are tessellated but the sheet renders.

### 2.3 Session → drawing (text-prompt session)

- [ ] **Steps:** In draft mode, open the DraftingWorkspace. Select a recent session from the session picker (a session generated from a text prompt, not an upload). Click "Generate Drawing".
  - **Expected:** The SCAD code is compiled via the WASM worker client-side, producing an STL. That STL is POSTed to the drawing endpoint. A drawing sheet is returned. No credit modal appears. The session title is used in the drawing title block if applicable.

### 2.4 Session → drawing (assembly session — graceful toast)

- [ ] **Steps:** Generate a multi-part assembly from a prompt (e.g. "a simple two-part snap-fit: a peg and a socket"). Ensure the result is rendered in AssemblyViewer. Switch to draft mode and navigate to the DraftingWorkspace. Pick that assembly session.
  - **Expected:** A toast/notice informs the user that assembly sessions are not supported for 2D drawing generation (or that drawing multi-part assemblies is limited). The error is graceful — no crash, no uncaught exception in the console, and the user can pick a different session.

### 2.5 FlipToggle — from landing page

- [ ] **Steps:** Navigate to `/` (landing page). Locate the FlipToggle in the nav (labelled 3D↔2D or forge↔draft).  Click it.
  - **Expected:** The FlipCurtain animation plays (~0.5 s down, ~0.5 s up). After the curtain lifts, the page shows draft-mode landing content (blue accent, "3D models to dimensioned 2D drawings in seconds" hero copy, "Upload Your First Model" CTA).

### 2.6 FlipToggle — from a static page

- [ ] **Steps:** Navigate to `/pricing` (or `/about`, `/docs`). Use the FlipToggle in the nav.
  - **Expected:** Curtain animation plays. The page re-renders in draft-mode color palette (blue accent instead of amber). Nav shows draft-mode label.

### 2.7 FlipToggle — from Dashboard

- [ ] **Steps:** Log in. Navigate to `/dashboard`. Click the FlipToggle.
  - **Expected:** Curtain plays. Dashboard re-renders in draft palette. Session cards gain a "Generate drawing" action. The "New model" quick-action (forge-only) is hidden or replaced.

### 2.8 FlipToggle — from PromptWorkspace

- [ ] **Steps:** Open `/create` (forge mode). Click the FlipToggle.
  - **Expected:** Curtain plays. Route navigates to `/create` in draft mode, rendering DraftingWorkspace instead of PromptWorkspace.

### 2.9 Flip blocked mid-generation — tooltip shown

- [ ] **Steps:** Start generating a 3D model (click the Generate button so `isGenerating` is true). While the generation loader is spinning, hover over or click the FlipToggle.
  - **Expected:** The toggle does not fire the curtain. A tooltip appears explaining why flipping is disabled (e.g. "Cannot switch modes during generation"). After generation completes the toggle becomes active again.

### 2.10 Reduced-motion — instant swap

- [ ] **Steps:** In OS accessibility settings (macOS: System Settings → Accessibility → Display → Reduce Motion), enable reduced motion. Return to the browser. Click the FlipToggle.
  - **Expected:** No curtain animation plays. Mode switches instantly. The `data-mode` attribute on `<html>` or the app root changes without any transitional overlay.

### 2.11 `?mode=draft` deep link

- [ ] **Steps:** Close all tabs. Open a fresh browser tab and navigate directly to `http://localhost:5173/?mode=draft`.
  - **Expected:** The app loads in draft mode without any flash of forge-mode content. The landing page shows draft copy. The `forgecad-app-mode` key in `localStorage` reflects `draft` after load.

### 2.12 Draft landing — correct copy and hero

- [ ] **Steps:** Enter draft mode. View the landing page.
  - **Expected:**
    - Hero headline reads something like "3D models to dimensioned 2D drawings in seconds" (or the authored variant).
    - CTA button reads "Upload Your First Model" (or the authored variant).
    - Hero mockup shows a static SVG composed of a 3D isometric view and a dimensioned 2D sheet.
    - Accent color is drafting blue (`#4da3ff` or similar), not the amber of forge mode.

---

## Stage 3 — Free-Model Routing (flag-gated)

> Requires `ENABLE_FREE_MODELS=1` and `FREE_MODEL_ROUTING=1` set in backend `.env`. Restart the server after adding these.

### 3.1 Free badge in model dropdown

- [ ] **Steps:** With free-model flags ON, open the PromptWorkspace. Click the model selector dropdown.
  - **Expected:** Free-tier models (e.g. `qwen/qwen3-coder:free`, `openai/gpt-oss-120b:free`) appear in the list. Each has a visible **"Free"** badge.

### 3.2 Free model routes without error

- [ ] **Steps:** Select a free model from the dropdown. Submit a simple prompt ("a 20mm cube").
  - **Expected:** Generation completes without a 402 or hard error. The model used is logged server-side (grep `[model-served]` in uvicorn logs). Credits are still consumed from the user perspective (user-facing credit economy is unchanged).

### 3.3 Vision call stays on paid endpoint

- [ ] **Steps:** With free-model flags ON, upload a drawing image (PDF or PNG) to the DrawingUploader at `/app`. Submit for processing.
  - **Expected:** Server logs show a paid (non-`:free`) model handled the vision call. No free-endpoint privacy leak on customer-uploaded content. (Check uvicorn logs for the model-served line.)

### 3.4 PDF upload notice in `/app`

- [ ] **Steps:** Navigate to `/app` (the DrawingUploader). Look for upload instructions or notice text near the file input.
  - **Expected:** A notice informs the user that PDF processing uses paid, privacy-preserving endpoints (or equivalent copy making the privacy policy clear).

---

## Runtime QA — Prior Performance Waves

### PQ.1 WASM instance reuse across 10+ refinements

- [ ] **Steps:** Generate a model. Make 10 consecutive refinements ("make it taller", "add a fillet", etc.) in the same session.
  - **Expected:** No crash or WASM memory error across all 10 refinements. Each refinement completes in roughly the same time as the first (no cold-start penalty after the first compile). Check the browser console for any "OOM" or "abort" messages.
- [ ] **Kill-switch check:** Set `REUSE_WASM_INSTANCE=false` in `cad-frontend/src/worker/openSCAD.ts` (or the env that controls it). Verify the app still works (each compile cold-starts). Revert to `true`.

### PQ.2 Crash-retry still works (WASM crash recovery)

- [ ] **Steps:** With WASM reuse enabled, deliberately submit a prompt that generates invalid OpenSCAD (e.g. a malformed SCAD snippet if you have a dev override). Observe the worker crash. Submit a valid prompt immediately after.
  - **Expected:** The worker recovers (restarts the WASM instance) and the next generation succeeds. No "worker is dead" stuck state.

### PQ.3 Demand frameloop — auto-rotate

- [ ] **Steps:** Open a session with a 3D model. Observe the renderer's CPU/GPU usage in DevTools Performance tab or Activity Monitor while the model is **not** being interacted with.
  - **Expected:** Frame rate drops to near 0 fps when idle (on-demand rendering). Enable auto-rotate (if the option exists). Frames resume. Stop auto-rotate — frames drop again.

### PQ.4 Demand frameloop — gizmo hover

- [ ] **Steps:** With a 3D model open, hover over the ViewCube/gizmo in the corner.
  - **Expected:** The gizmo reacts (highlights, animates) — meaning a frame was rendered on hover. No jank. Release hover — rendering stops.

### PQ.5 Demand frameloop — cross-section drag

- [ ] **Steps:** Activate the cross-section tool in the 3D viewer. Drag the section plane slider or handle.
  - **Expected:** Frames render continuously while dragging (smooth section update). When you release, rendering stops.

### PQ.6 Demand frameloop — initial render

- [ ] **Steps:** Open a session. Time from the STL finishing load to the model appearing on screen.
  - **Expected:** The model renders on first frame after load without requiring a mouse interaction to trigger the first paint.

### PQ.7 Ortho / persp toggle continuity

- [ ] **Steps:** In the 3D viewer, switch between Orthographic and Perspective projections (button or hotkey).
  - **Expected:** The model stays in view (camera does not reset to origin). The toggle does not destroy and recreate the WebGL context. Switching back and forth several times shows no memory leak or visual glitch.

### PQ.8 ModernWorkflow flows post-selector-refactor

- [ ] **Steps:** Run through the full ModernWorkflow: new session → prompt → generate → refine → export (STL, STEP). Verify each step transitions correctly.
  - **Expected:** No stuck loading states. Selector subscription does not cause spurious re-renders (if profiling shows >3 renders per interaction, investigate the zustand subscription).

### PQ.9 PostHog loads only after consent

- [ ] **Steps:** Open the app in a private/incognito window (no prior consent). Open DevTools → Network tab. Filter by `posthog.io` or `ph-us-1.posthog.com`.
  - **Expected:** No PostHog network requests fire before the cookie/consent banner is interacted with. Accept consent — PostHog requests appear. Reject — no PostHog requests.

### PQ.10 Brotli serving of WASM asset

- [ ] **Steps:** Ensure the backend or CDN is serving with brotli. Run:
  ```bash
  curl -sI -H "Accept-Encoding: br" \
    http://localhost:5173/assets/openscad.wasm \
    | grep -i content-encoding
  ```
  - **Expected:** Response header `content-encoding: br` is present. If vite-serve does not brotli in dev, run `npm run build && npx serve dist` and test against the production build instead.

### PQ.11 Backend docker image boot

- [ ] **Steps:** Build and start the production docker image:
  ```bash
  docker compose -f docker-compose.prod.yml up --build -d
  docker logs forgecad-backend --follow
  ```
  - **Expected:** uvicorn starts cleanly. Two worker processes are visible in logs. No import errors. App responds at `http://localhost:8000/health` within 30 seconds.

### PQ.12 Graceful shutdown (SIGTERM reaches uvicorn)

- [ ] **Steps:** With the docker container running:
  ```bash
  docker stop forgecad-backend
  docker logs forgecad-backend --tail 20
  ```
  - **Expected:** Uvicorn logs show `Shutting down` and `Finished server process` — confirming SIGTERM reached the actual uvicorn process (not just the conda wrapper). No in-flight requests are hard-killed without a log entry.

### PQ.13 Redis rate-limit sharing across 2 workers

- [ ] **Steps:** Start the stack with `REDIS_URL` configured and 2 uvicorn workers. Send 10 drawing-generate requests (the rate limit ceiling) from the same IP, distributing them round-robin across workers (or just rapid-fire — the load balancer will spread them).
  - **Expected:** The 11th request returns 429 regardless of which worker receives it, confirming the counter is shared in Redis and not per-process memory.
  ```bash
  # Simple round-robin test (requires redis-cli to inspect key)
  redis-cli keys "*rate*"
  ```

---

## Sign-off

| Section | Tester | Date | Pass / Fail / Notes |
|---|---|---|---|
| Stage 1 — Drawing Engine | | | |
| Stage 2 — Flip Mode | | | |
| Stage 3 — Free-Model Routing | | | |
| Runtime QA — WASM & Frameloop | | | |
| Runtime QA — Infra (brotli, docker, redis) | | | |
