#!/bin/bash

# ForgeCad Neo - Quick Start Script
# This script helps you start the application quickly

echo "🚀 ForgeCad Neo - Quick Start"
echo "=============================="
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

echo "✅ Docker is running"
echo ""

# Start PostgreSQL
echo "📊 Starting PostgreSQL..."
docker-compose up -d

echo "⏳ Waiting for PostgreSQL to be ready..."
sleep 5

# Check PostgreSQL health
if docker-compose ps | grep -q "healthy"; then
    echo "✅ PostgreSQL is ready!"
else
    echo "⚠️  PostgreSQL might still be starting. Check logs with: docker-compose logs postgres"
fi

echo ""
echo "=============================="
echo "✅ Backend is ready!"
echo ""
echo "Next steps:"
echo "  1. Open a new terminal and run:"
echo "     cd cad-backend"
echo "     ~/miniconda3/envs/forgecad/bin/uvicorn app.main:app --reload"
echo ""
echo "  2. Open another terminal and run:"
echo "     cd cad-frontend"
echo "     npm run dev"
echo ""
echo "  3. Visit http://localhost:5173"
echo "     Login with: admin@forgecad.local / admin123"
echo ""
echo "📚 Read COMPLETE_SETUP_GUIDE.md for detailed instructions"
echo "=============================="
