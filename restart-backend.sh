#!/bin/bash

echo "🔄 Restarting ForgeCad Backend..."

# Kill old process
echo "Stopping old backend..."
pkill -f "uvicorn app.main" 2>/dev/null
sleep 2

# Check if PostgreSQL is running
if ! docker ps | grep -q forgecad-postgres; then
    echo "Starting PostgreSQL..."
    cd /Users/abhisheksharma/work/forgecadneo
    docker-compose up -d
    sleep 5
fi

# Navigate to backend
cd /Users/abhisheksharma/work/forgecadneo/cad-backend

# Check if dependencies are installed
if ! ~/miniconda3/envs/forgecad/bin/python -c "import sqlalchemy" 2>/dev/null; then
    echo "Installing dependencies..."
    ~/miniconda3/envs/forgecad/bin/pip install -r requirements.txt
fi

# Start backend
echo ""
echo "🚀 Starting backend with new auth code..."
echo "Press Ctrl+C to stop"
echo ""
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
