#!/bin/bash
# Start backend server with conda environment

cd "$(dirname "$0")"

# Use forgecad environment (has all dependencies including sqlalchemy, pythonocc-core)
UVICORN="$HOME/miniconda3/envs/forgecad/bin/uvicorn"
if [ ! -x "$UVICORN" ]; then
    echo "ERROR: forgecad conda env not found at ~/miniconda3/envs/forgecad" >&2
    echo "Recreate it with:" >&2
    echo "  conda create -n forgecad python=3.13 pythonocc-core=7.9" >&2
    echo "  ~/miniconda3/envs/forgecad/bin/pip install -r requirements.txt" >&2
    exit 1
fi
echo "Starting ForgeCad Backend with forgecad environment..."
"$UVICORN" app.main:app --host 0.0.0.0 --port 8000 --reload
