#!/bin/bash

set -e

echo "🚀 ForgeCad Neo - Complete Startup"
echo "===================================="
echo ""

cd /Users/abhisheksharma/work/forgecadneo

# Step 1: Check Docker
echo "1️⃣ Checking Docker..."
if ! docker ps >/dev/null 2>&1; then
    echo "❌ Docker is not running!"
    echo "   Please start Docker Desktop first, then run this script again."
    exit 1
fi
echo "   ✅ Docker is running"

# Step 2: Start PostgreSQL
echo ""
echo "2️⃣ Starting PostgreSQL..."
if docker ps | grep -q forgecad-postgres; then
    echo "   ✅ PostgreSQL already running"
else
    docker-compose up -d
    echo "   ⏳ Waiting for PostgreSQL to be ready..."
    sleep 5
    echo "   ✅ PostgreSQL started"
fi

# Step 3: Start Backend
echo ""
echo "3️⃣ Starting Backend Server..."
pkill -f "uvicorn app.main" 2>/dev/null || true
sleep 1

cd cad-backend
~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 > /tmp/forgecad-backend.log 2>&1 &
BACKEND_PID=$!

echo "   ⏳ Waiting for backend to start..."
sleep 5

# Check if backend is running
if curl -s http://localhost:8000/docs >/dev/null 2>&1; then
    echo "   ✅ Backend running at http://localhost:8000"
    echo "   📝 API Docs: http://localhost:8000/docs"
else
    echo "   ❌ Backend failed to start!"
    echo "   Check logs: tail -f /tmp/forgecad-backend.log"
    exit 1
fi

# Step 4: Instructions for Frontend
echo ""
echo "4️⃣ Frontend Instructions:"
echo "   Run this in a NEW terminal window:"
echo "   cd /Users/abhisheksharma/work/forgecadneo/cad-frontend"
echo "   npm run dev"
echo ""
echo "===================================="
echo "✅ Backend is running!"
echo ""
echo "📋 Admin Credentials:"
echo "   Email: forgecad@neocodehub.com"
echo "   Password: F0rg3C@d_Neo2026"
echo ""
echo "🌐 URLs:"
echo "   Frontend: http://localhost:5173"
echo "   Backend API: http://localhost:8000"
echo "   API Docs: http://localhost:8000/docs"
echo ""
echo "📊 View backend logs:"
echo "   tail -f /tmp/forgecad-backend.log"
echo ""
echo "🛑 Stop all services:"
echo "   pkill -f 'uvicorn app.main'"
echo "   docker-compose down"
echo ""
