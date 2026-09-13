# Deploying the CAM + multi-sheet changes

`docker compose -f docker-compose.prod.yml up -d --build`

Everything below is already wired into the image and compose file. This is the
verification checklist, not a list of manual steps.

## What the build now includes

| | |
|---|---|
| `cadenv` | app + pythonocc-core 7.9 (STEP export) — unchanged |
| `camenv` | **new** — FreeCAD 1.1.3, used for polygon offsetting |

FreeCAD lives in its own conda env because it bundles its own OCCT, which
collides with the pythonocc-core pinning STEP export needs. The app talks to it
over a subprocess (`app/cam/freecad_worker.py`), which also keeps its LGPL code
out of the service. `FORGECAM_PYTHON` is set by the Dockerfile.

This adds roughly 1.5GB to the image. To skip it:

    WITH_CAM=0 docker compose -f docker-compose.prod.yml up -d --build

CAM then reports `toolpaths_available: false`; drilling and tapping still work,
pockets and contours do not.

## Verify after deploying

    curl -s https://<host>/api/cam/capabilities | jq '.toolpaths_available, .reason'

`true` and `null` means FreeCAD resolved. `false` means the image was built with
`WITH_CAM=0` or `FORGECAM_PYTHON` is wrong — the `reason` field says which.

Database tables (`forgecad_cam_tool_libraries`, `forgecad_cam_tools`,
`forgecad_cam_jobs`) are created automatically at startup. No migration to run.

## Volumes

`gcode:/data/gcode` is new. Generated `.nc` programs are written there rather
than to the container's temp dir, so a restart does not discard a program a
machinist is about to run.

## Resource limits

Backend raised to 4G / 2.0 CPU. The offsetting subprocess loads its own OCCT
alongside the API workers; at the previous 2G a pocket job could OOM.

## Timeouts

Both proxy layers are 600s. They must stay aligned — an outer timeout shorter
than the inner one 504s a generation the backend is still working on.

Free models are slow: ~150s for a simple text part, and a multi-sheet drawing
can exceed even 600s. Paid frontier models finish in well under a minute. If
free-tier users report 504s on drawing uploads, that is why — the fix is to
point `DEFAULT_FREE_VISION_AI_MODEL` at a faster free model, or to let that tier
fall through to paid.

## Environment

All new variables are optional and documented in
`cad-backend/.env.production.example`: the four model defaults, plus
`ALLOW_FREE_MODELS_WITH_FILES`, `FORGECAM_PYTHON` and `FORGECAD_GCODE_DIR`.

Note `ALLOW_FREE_MODELS_WITH_FILES` is **off** in production by default. It is
set to `1` in the local dev `.env`; do not carry that over unless you accept
uploaded drawings going to endpoints that may retain or train on them.
