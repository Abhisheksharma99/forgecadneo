#!/bin/bash
# Start backend server with conda environment

cd "$(dirname "$0")"

# Use forgecad environment (has all dependencies including sqlalchemy, pythonocc-core)
echo "Starting ForgeCad Backend with forgecad environment..."
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
