# ForgeCadNeo — Flip Mode (3D→2D), Drawing Engine & Free-Model Routing Plan

**Date:** 2026-07-08 · **Status:** v2 — reviewed (feasibility / completeness / scope panels), ready to implement
**Scope:** (A) deterministic 3D→2D dimensioned drawing generation · (B) app-wide "flip mode" toggle with curtain transition · (C) free-model routing to cut AI API costs.

---

## 0. Key decisions & assumptions (read first)

1. **3D→2D uses zero AI.** Drawing generation is deterministic OCCT HLR (hidden-line-removal) projection — verified working in the `forgecad` conda env (`HLRBRep_Algo` smoke test produced correct visible/hidden edges for a box-with-hole). Output is dimensionally exact — a marketing advantage over AI-estimated results.
2. **Drawing generation costs 0 credits** (matches existing precedent: deterministic exports are free, only AI calls bill). Protected instead by a strict **literal** rate limit (`@limiter.limit("10/minute")`, like payments' `"5/minute"` — NOT `get_tier_limit`, which resolves to 100/min for everyone). A **0-amount `drawing_2d` credit transaction** is written per generation so retention/analytics (which filter on `transaction_type`) don't treat draft-mode users as dormant.
3. **v1 drawings are stateless** — POST model → get drawing back, like every existing export (the `forgecad_exports` table is written by nothing; that's the precedent). No new DB table at v1. A drawings library/history is deferred (see Backlog). Note: this project has **no Alembic** — tables come from `Base.metadata.create_all` (`app/core/database.py:69`) + raw SQL in `db/` — relevant when the backlog item lands.
4. **Mode names:** `forge` (current 2D/text→3D) and `draft` (new 3D→2D). Draft theme is a **dark blueprint palette** (drafting-blue accent replacing amber). Light theme rejected: dozens of hardcoded white-alpha utilities in `index.css` assume dark backgrounds.
5. **Output formats at v1: SVG (canonical) + DXF.** PDF is served by browser print of the SVG sheet; a reportlab PDF renderer is deferred (Backlog).
6. **Sessions rarely have server-side geometry in prod** (`stl_path` only via dev-only `/execute`; `step_path` only after a prior STEP export; prod image has no OpenSCAD CLI). The reliable session→drawing flow is **client-side**: fetch session `scad_code` → compile in the existing OpenSCAD WASM worker → POST the STL. Server-side `step_path` is used opportunistically when `has_step` is true. There is **no** `/from-session` server endpoint.
7. **NVIDIA NIM free tier is dev/eval ONLY per its Trial ToS** (prohibits serving real end-users). Since the same Nemotron free models are on OpenRouter anyway, **v1 routing is OpenRouter-only** — no NIM plumbing. Revisit only if dev traffic ever exhausts the OpenRouter quota.
8. **Production free-model usage = OpenRouter `:free` variants** + one-time **$10 credit purchase** (unlocks 1,000 free req/day vs 50; 20 req/min cap regardless) + a **cheap paid terminal fallback** (e.g. `deepseek/deepseek-v4-flash` $0.09/M in) so users never see a hard failure. **As of 2026-07-07 there are NO `qwen3-vl:free` / `glm-4.6v:free` variants.** Current free vision: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, `nvidia/nemotron-nano-12b-v2-vl:free`, `google/gemma-4-31b-it:free`. Free code: `qwen/qwen3-coder:free`, `openai/gpt-oss-120b:free`, `nvidia/nemotron-3-super-120b-a12b:free`. Free slugs rotate without notice → chains are config-driven, never hardcoded.
9. **User-facing credits unchanged** (1 credit per AI generation regardless of model). Free models cut *our* COGS silently. "Free models cost 0 credits" is a documented future product decision (requires making the upfront `require_credit_available` 402-check model-aware — `dependencies/credits.py:68-84`; integer credit columns allow only 0-vs-1).
10. **Privacy hard rule:** most `:free` endpoints require allowing provider training. Router policy: text prompts may route free; **customer-uploaded drawings/PDFs (vision calls) go to paid no-training endpoints by default**.
11. **PyMuPDF is AGPL and already shipped** (`requirements.txt:42`, used at `multi_model_client.py:200-214`) — live licensing exposure. Replacement with `pypdfium2` (BSD/Apache) is a flagged fast-follow ([v1.1] task), not a launch blocker.
12. **Mode swap is route-stable:** same URLs render mode-conditional lazy components with `key={mode}` remount (also sidesteps the hooks-in-loop landmine — `useInView` inside `.map`, `LandingPage.tsx:773` etc.). Draft workspace is a **new page**, not a fork inside 1.8k-line `PromptWorkspace.tsx`. Admin pages are explicitly out of flip scope.
13. **Env skew fixed first:** local `forgecad` env = pythonocc 7.9.0, prod Dockerfile pins 7.7.2; `svgwrite` installed locally but absent from requirements.txt; `pymupdf` in requirements but missing locally. Phase 0 reconciles before any feature code.

---

## Feature A — 3D→2D Drawing Engine (backend)

### A1. Geometry sources (quality ladder)
| Source | Quality | Path |
|---|---|---|
| Uploaded STEP (draft workspace) | Exact BREP — clean edges, true circles | `STEPControl_Reader` (pattern exists: `viewer_service.py:59`) |
| Session with `has_step` | Exact-ish (often sewn) | stored `step_path`, guard `os.path.exists` |
| WASM-compiled STL (upload / session→WASM) | Tessellated — needs cleanup | `convert_stl_to_step` sew (`cadquery_replay.py:446`) + `ShapeUpgrade_UnifySameDomain` |

Curved surfaces from STL stay faceted (UnifySameDomain merges planar faces only): prefer STEP wherever possible; use `HLRBRep_PolyAlgo` (fast, mesh-native) for mesh sources; circle dims from meshes via circle-fitting or omitted. UI copy sets expectations for STL-sourced drawings.

### A2. New module `app/core/drawing/`
- `projector.py` — per-view HLR: `HLRBRep_Algo` (BREP) / `HLRBRep_PolyAlgo` (mesh), `HLRAlgo_Projector(gp_Ax2)`, `HLRBRep_HLRToShape` → visible + hidden edge sets; discretize via `BRepAdaptor_Curve` + `GCPnts_QuasiUniformDeflection` → polylines; preserve exact circle/arc records for `GeomAbs_Circle` edges.
- `dimensioner.py` — overall W/H/D per view from `Bnd_Box`/`BRepBndLib` with offset-stacked dimension lines; circular-edge Ø/R callouts + center marks (BREP sources); dimension each circle, cap total callouts per view (convention polish like `4× Ø8` deferred).
- `layout.py` — A4/A3 landscape sheet (mm space), ISO 5455 standard scale selection (1:1, 1:2, 1:5, 1:10, 2:1…), third-angle view grid (front/top/right + iso corner), view labels, ISO 7200-style title block (part name, scale, units, date, "ForgeCadNeo").
- `renderer_svg.py` — svgwrite; layered groups: `visible` (solid), `hidden` (dashed), `dimensions`, `annotations`, `titleblock`. SVG is the canonical format returned to the frontend.
- `renderer_dxf.py` — ezdxf 1.4.4: layers VISIBLE/HIDDEN/DIM/TITLE, LWPOLYLINE/CIRCLE/ARC; **dims as plain geometry (lines + text on DIM layer)** — associative DIMENSION entities deferred. Distinct from (and later replacing) the flat `convert_stl_to_dxf` top-view silhouette.
- Robustness: per-view timeout (~20 s, 60 s total), trimesh decimation guard for dense meshes. No result cache at v1 (no repeat-read pattern while stateless).

### A3. API — stateless, in new router `app/api/drawings.py` (registered in `main.py:148-163`)
Naming: `app/models/drawing.py` / `forgecad_drawings` already means *uploaded input* drawings — new artifacts are "generated drawings" in all naming.
- `POST /api/drawings/generate` — multipart file (`.stl` | `.step`/`.stp`) + options; optional `session_id` query param for title/logging only.
- Options: `views` (default front/top/right/iso), `sheet` (A4/A3), `format` (`svg` → per-view SVG JSON + layout metadata; `dxf` → FileResponse blob), `include_hidden`, `include_dimensions`, `scale` (auto|explicit).
- **HLR runs in `run_in_executor`** (CPU-bound; must not block the event loop) from day one.
- Auth `get_current_user` (works for `fcn_` API keys too — confirm dependency choice), literal rate limit `"10/minute"`, **geofence check** (org geofence lives inside credit deps today — `dependencies/credits.py:40-50` — a 0-credit endpoint must re-apply it explicitly), 0-amount `drawing_2d` transaction + activity log, error surfaces (413 too-large / 422 bad geometry / 504 timeout).
- Extend `GET /api/hybrid/export-capabilities` (`hybrid_api.py:1471`) with `"drawing": true` (flat bool dict — fits).
- Extend retention filters (`api/retention.py:150`, `retention_email_service.py:548/763/904/942`) to count `drawing_2d` as activity.

### A4. Tests (`conda run -n forgecad pytest`)
Golden geometry: box → 4 visible edges/front; box-with-hole → hidden circle + Ø dim; cylinder → silhouette + centerline; sewn bracket STL → clean prismatic edges via UnifySameDomain/PolyAlgo. SVG structural assertions (layer groups, dim counts), `ezdxf.audit()` clean, scale-selection units, timeout/decimation behavior. API tests: happy paths per file type, auth, 429, bad files.

---

## Feature B — Flip Mode UX (frontend)

### B1. Mode foundation
- `src/store/appModeStore.ts` — zustand + persist (`forgecad-app-mode`), `mode: 'forge' | 'draft'`, `flip()`, `_hasHydrated` guard (pattern: `workflowStore.ts:305-333`). Named `appMode` — `workflowStore.workflowMode` already means something else.
- Pre-hydration inline script in `index.html` sets `document.documentElement.dataset.mode` before first paint (no flash).
- **`?mode=draft` URL param** overrides/sets the store on load — makes draft mode shareable/linkable for marketing.
- AppShell keeps `data-mode` synced; PostHog `mode_flipped` event (consent-gated, `src/lib/analytics.ts`).

### B2. Draft theme (CSS only)
- `[data-mode="draft"]` override block after `:root` in `src/index.css`: `--accent` → drafting blue (e.g. `#4da3ff`), `--secondary`, `--accent-glow`, subtle blueprint-grid background var. Dark base retained. Contrast AA check on accent pairs.
- Var-ify hardcoded colors that won't auto-flip: Toaster hex (`App.tsx:92-113`), GizmoViewcube hoverColor `#e8a23e` (`viewer/STLViewer.tsx:263`), ambient glow rgba (`PromptWorkspace.tsx:786`). Canvas bg `#3B3B3B` is neutral — leave.

### B3. Curtain transition
- `src/components/FlipCurtain.tsx` — framer-motion (^12.23, already used) fixed inset-0 overlay in AppShell (`App.tsx:117-120`): drop (~0.5 s) → at full cover set `data-mode` + flip store + navigate if route has a mode counterpart → lift (~0.5 s).
- **Preload the opposite-mode lazy chunk when the curtain starts dropping** (else first flip shows a Suspense spinner mid-transition).
- **Toggle disabled (with tooltip) while `isGenerating || isCompiling`** — flipping mid-generation would orphan in-flight AI/WASM work and race `workflowStore` persistence.
- `prefers-reduced-motion` → instant swap.

### B4. Toggle surface
- One shared `<FlipToggle />` (2D⇄3D slider styled like a theme switch) in **all four navs**: `LandingPage.tsx:446-459`, `StaticPageLayout.tsx:39-52`, `Dashboard.tsx:276-303`, workspace headers. CommandPalette entry + hotkey (`useKeyboardShortcuts.ts`).

### B5. Mode-conditional routes (stable URLs)
- `/` → LandingPage (forge) | draft landing variant. `/create` → PromptWorkspace | `DraftingWorkspace` (lazy). `/dashboard` → same page, mode-aware (below). `/app` forge-only; its nav entry + Dashboard quick-actions hidden in draft mode. `key={mode}` remount on routed elements.

### B6. Draft workspace + drawing viewer
- `src/pages/DraftingWorkspace.tsx` — input: upload `.step/.stp/.stl` **or** pick a recent session (reuses `useRecentSessions`); options panel; generate → `POST /api/drawings/generate`; result → DrawingViewer. Includes empty states, file validation/size caps, and **no chat/credit UI** (deterministic pipeline — the credits-exhausted modal must be unreachable from draft flow).
- Session→drawing: fetch session `scad_code` → compile via existing `useOpenSCAD` WASM worker → POST resulting STL (server `step_path` used only when `has_step`).
- `src/components/drawing/DrawingViewer.tsx` + `useDrawingStore.ts` (pattern: `useViewerState.ts`) — pan/zoom SVG (wheel + drag, no new dep), layer toggles (hidden lines / dimensions), view labels, downloads (SVG/DXF) + print (PDF path).
- **Forward-mode integration ships first (value before flip):** "2D Drawing" button in the PromptWorkspace export row (`PromptWorkspace.tsx:1055-1160`) → posts compiled STL → DrawingViewer as a third viewer-slot branch (beside AssemblyViewer|STLViewer at `:1167-1195`). **Must NOT call `useCreditGuard.assertCreditsAvailable()`.** `GenerationLoader` gets a `'3d-to-2d'` phase-script variant. Relabel the legacy DXF button ("Flat outline (DXF)", `PromptWorkspace.tsx:1098-1108`) to avoid two confusable DXF exports.
- Dashboard draft mode: same sessions list with a **"Generate drawing"** action per session (no separate drawings history at v1).

### B7. Mode-variant content
- `src/content/landingContent.ts` — extract LandingPage's array-shaped copy (features/comparisons/testimonials/techCapabilities/faqs/stats/steps/subFeatures) + hero strings + Two-Paths cards + **footer tagline** (`LandingPage.tsx:1307`) into `Record<'forge'|'draft', LandingContent>`. **Equal array lengths across modes.** Refactor first with forge copy only (pixel-identical), then author draft copy.
- Draft hero: "3D models to dimensioned 2D drawings in seconds", CTA "Upload Your First Model", claim "Exact OCCT geometry — not AI-estimated". Hero mockup: **static composed SVG** (3D iso → dimensioned sheet); animated typewriter-equivalent deferred.
- `EXAMPLE_PROMPTS` (`PromptWorkspace.tsx:178-187`) → mode-keyed module; draft workspace gets its own examples.
- One-time (NOT mode-variant): DocsPage "Drawing Generation" section + new-endpoint API docs line; StatusPage capability row (keyed off `export-capabilities.drawing`); PricingPage tier bullets (2D drawing export, all tiers); Terms/Privacy/Refund rewritten once bidirectionally. `index.html` meta already direction-neutral.

---

## Feature C — Free-Model Routing (backend, OpenRouter-only at v1)

### C1. Model registry (`multi_model_client.py`)
- `ModelConfig` gains `cost_tier: 'free'|'cheap'|'premium'` (**`supports_tools` already exists** at `:41`, default True — set it *accurately*, i.e. False where a free endpoint lacks function calling; same for `supports_vision`). Register free models in `AVAILABLE_MODELS`; availability keyed to `OPENROUTER_API_KEY` as today.
- `.env.example` documents: `ENABLE_FREE_MODELS`, `FREE_MODEL_ROUTING`, the one-time $10 OpenRouter unlock, and the account privacy-toggle steps for free endpoints.

### C2. Fallback router — `app/ai/model_router.py`
- Config-driven ordered chains per task type (env/JSON — slugs rotate):
  - `code_gen`: `qwen/qwen3-coder:free` → `openai/gpt-oss-120b:free` → `nvidia/nemotron-3-super-120b-a12b:free` → `deepseek/deepseek-v4-flash` (paid terminal).
  - `vision`: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` → `nvidia/nemotron-nano-12b-v2-vl:free` → `google/gemma-4-31b-it:free` → `qwen/qwen3-vl-30b-a3b-instruct` (paid terminal) — subject to the §0.10 privacy rule.
- On 429/402/5xx/unsupported: **skip to next slug immediately** (don't back off on free tiers); existing `call_with_retry` backoff applies only to the terminal paid model. One log line per request: which model actually served (COGS attribution via grep; no rollup job).
- **Capability guard:** the outer agent (`tool_based_agent.py`) needs function calling — if the resolved model has `supports_tools=False`, bypass to the direct code-gen path (`scad_generator` — already exists as fallback). Capability flags are **static config**, not runtime probing.
- Wired into `process_with_tools()` (`tool_based_agent.py:506` choke point) / `scad_generator` behind `ENABLE_FREE_MODELS` (default off → byte-identical behavior until flipped).

### C3. Frontend
- Model dropdown is server-driven (`GET /api/hybrid/models`) — free models appear automatically; add a "Free" badge from `cost_tier` and update the `DEFAULT_MODELS` fallback (`PromptWorkspace.tsx:169-176`).

### C4. Flagged fast-follows ([v1.1] tasks, not launch blockers)
- **pymupdf → pypdfium2** (AGPL removal; parity-test PDF→PNG on sample drawings).
- **pdfplumber vector-first PDF extraction** (CAD-exported PDFs: text+geometry context injection, raster fallback for scans; also resolves the `/app` DrawingUploader PDF gap — no pdf.js client-side).

---

## Phases & dependency order

```
P0 env ─┬→ P1 engine → P2 API → P3 forward-mode viewer ─┐
        │                                                ├→ P5 draft workspace → P6 content
        │              P4 flip shell (independent) ──────┘
        └→ P7 free-model routing (independent; any time after P0)
P8 hardening/rollout last
```

Staged shipping: **Stage 1** = P0–P3 (2D-drawing export inside today's app — immediate user value). **Stage 2** = P4–P6 (the flip). **Stage 3** = P7 flag-on. Each stage independently deployable, changelog entry each.

## Micro-task list (mirrors the session todo list — 38 core + 2 [v1.1])

**P0 — Environment (2):** P0.1 requirements/env sync + drawing-env smoke script · P0.2 Dockerfile pythonocc 7.9.0 bump
**P1 — Engine (8):** P1.1 BREP HLR single view · P1.2 mesh path (sew/Unify/PolyAlgo/decimation) · P1.3 multi-view third-angle · P1.4 bbox dims + stacking · P1.5 circle callouts + center marks · P1.6 sheet layout/scale/title block · P1.7 SVG + DXF renderers · P1.8 timeouts + engine test suite
**P2 — API (4):** P2.1 stateless `POST /api/drawings/generate` + executor offload + router registration · P2.2 options/response schema + error surfaces · P2.3 auth/rate-limit/geofence/`drawing_2d` transaction + retention filters · P2.4 export-capabilities flag + API tests
**P3 — Forward viewer (4):** P3.1 `drawingsAPI.ts` client · P3.2 DrawingViewer + useDrawingStore · P3.3 export-row button (no credit guard) + viewer-slot branch + loader variant · P3.4 options popover + legacy-DXF relabel
**P4 — Flip shell (5):** P4.1 appModeStore + pre-hydration + `?mode=` param · P4.2 draft CSS palette · P4.3 var-ify stragglers · P4.4 FlipCurtain (guards/preload/reduced-motion/analytics) · P4.5 FlipToggle ×4 + palette + hotkey
**P5 — Draft workspace (3):** P5.1 DraftingWorkspace (upload/session, states, no credit UI) · P5.2 mode-conditional routes + dashboard mode-awareness · P5.3 session→WASM→drawing flow
**P6 — Content (5):** P6.1 landingContent extraction (pixel-identical) · P6.2 draft copy authoring · P6.3 static mirrored hero SVG · P6.4 mode-keyed examples · P6.5 one-time statics (docs/status/pricing/legal/API docs)
**P7 — Free models (4 + 2 flagged):** P7.1 registry (`cost_tier`, accurate capability flags, env docs) · P7.2 model_router (chains, skip-fallback, capability guard, serve log) · P7.3 wire-in behind flag + privacy rule · P7.4 Free badge + DEFAULT_MODELS · [v1.1] P7.5 pymupdf→pypdfium2 · [v1.1] P7.6 pdfplumber vector-first
**P8 — Hardening (3):** P8.1 concurrency sanity (5 parallel drawings don't stall AI endpoints) · P8.2 cross-browser/mobile pass · P8.3 e2e manual checklist + staged rollout/changelog

Full task descriptions with per-task verify criteria live in the session todo list (created alongside this doc).

## PERF track (independent — added 2026-07-08, tasks #41–56)

A multi-agent audit (frontend/backend/infra finders + adversarial verification; 18/20 findings confirmed) produced 16 performance tasks runnable independently of the feature phases. Highest impact: **[PERF.1/2]** sync `httpx.post` and OCCT/G-code calls block the single event loop for the full duration of every AI call and export; **[PERF.6/9]** single uvicorn worker + `conda run` PID 1 (SIGTERM never reaches uvicorn — lifespan shutdown never runs); **[PERF.7/8]** single-stage Docker image ships the build toolchain, and the 12 MB WASM ships gzip-only (no brotli); **[PERF.11–13]** WASM instance cold-started every compile, ModernWorkflow subscribes to the whole zustand store, camera toggle destroys the WebGL context. Sequencing notes: PERF.1/2 before-or-with PERF.6; PERF.6/7/9 are one Dockerfile PR; PERF.1/2 use the same `run_in_executor` pattern P2.1 mandates for the drawings endpoint. P0.1/P0.2 are complete: env synced, smoke script green locally AND in the rebuilt 7.9.0 container.

---

## Backlog (deliberately deferred — do not build at v1)
1. **Drawings persistence + dashboard library** (`GeneratedDrawing` via `create_all` + `db/` SQL — no Alembic here; list endpoint, SVG thumbnails, re-download).
2. **PDF renderer** (reportlab) — browser print covers v1.
3. **Result cache** (sha256 model+options) — pointless while stateless.
4. **Public `/viewer` "Generate drawing" button** — cheapest draft-mode lead-gen on the site (no-auth STEP/STL upload + lead capture already exist); needs its own stricter anonymous rate limit.
5. **NVIDIA NIM dev-only provider** — only if OpenRouter's 1,000/day dev quota ever hurts.
6. **0-credit economy mode** (model-aware `require_credit_available`).
7. **Associative DXF DIMENSION entities**; **`4× Ø8` dedupe convention**; **animated draft hero**.
8. Pre-existing adjacent bug (not this project): OpenSCAD worker's 2D-SVG fallback output is mishandled as STL by PromptWorkspace (`worker/openSCAD.ts:256-283`).

## Risk register (top items)
1. **Mesh-source drawing quality** (faceted arcs, lossy circle dims) — STEP-first ladder, PolyAlgo, UnifySameDomain; set UI expectations for STL-sourced drawings.
2. **HLR CPU cost / event-loop blocking** — executor offload from day one, literal 10/min limit, timeouts, decimation; P8.1 verifies.
3. **Free-slug rotation / free-tier 429s** — config-driven chains + paid terminal fallback; never a user-visible hard failure.
4. **Privacy on free endpoints** — hard router rule (§0.10); Privacy policy update in P6.5.
5. **Flip racing in-flight work** — toggle disabled while generating/compiling (P4.4).
6. **Hooks-in-loop crash on content swap** — equal array lengths + `key={mode}` remount.
7. **Geofence/retention blind spots on a 0-credit endpoint** — explicitly handled in P2.3.
8. **prod/local env skew** (pythonocc 7.7.2 vs 7.9.0) — P0.2 lands before any drawing code merges.
9. **Rate limiter is per-IP, per-process (memory://)** — pre-existing gap, noted not fixed here.
