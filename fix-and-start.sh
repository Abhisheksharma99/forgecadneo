#!/bin/bash

set -e  # Exit on any error

echo "🔧 ForgeCad Neo - Complete Fix and Startup"
echo "=========================================="
echo ""

cd /Users/abhisheksharma/work/forgecadneo

# Step 1: Kill any running backend
echo "1️⃣ Stopping any running backend..."
pkill -f "uvicorn app.main" 2>/dev/null || true
pkill -f "python.*app.main" 2>/dev/null || true
sleep 2

# Step 2: Start PostgreSQL if not running
echo "2️⃣ Checking PostgreSQL..."
if ! docker ps | grep -q forgecad-postgres; then
    echo "   Starting PostgreSQL..."
    docker-compose up -d 2>/dev/null || true
    sleep 5
else
    echo "   ✅ PostgreSQL already running"
fi

# Step 3: Install backend dependencies
echo "3️⃣ Installing backend dependencies..."
cd cad-backend
~/miniconda3/envs/forgecad/bin/pip install -q -r requirements.txt
echo "   ✅ Dependencies installed"

# Step 4: Test imports
echo "4️⃣ Testing Python imports..."
~/miniconda3/envs/forgecad/bin/python -c "
import sqlalchemy
import passlib
import jose
from app.core.config import settings
print('   ✅ All imports successful')
print(f'   Database: {settings.DATABASE_URL.split(\"@\")[1]}')
" || {
    echo "❌ Import test failed. Installing missing packages..."
    ~/miniconda3/envs/forgecad/bin/pip install sqlalchemy psycopg2-binary passlib python-jose[cryptography] pydantic-settings
}

# Step 5: Start backend
echo "5️⃣ Starting backend..."
echo ""
echo "   Backend will start in foreground."
echo "   You should see: 🚀 Starting ForgeCad Neo..."
echo "   Press Ctrl+C to stop"
echo ""
echo "=========================================="
echo ""

~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
