#!/bin/bash
set -e

echo "=== ForgeCadNeo Production Deployment ==="
echo ""

# Check that .env exists
if [ ! -f "./cad-backend/.env" ]; then
    echo "ERROR: cad-backend/.env not found!"
    echo "Copy cad-backend/.env.production.example to cad-backend/.env and fill in values."
    exit 1
fi

echo "Building images..."
docker compose -f docker-compose.prod.yml build

echo ""
echo "Starting containers..."
docker compose -f docker-compose.prod.yml up -d

echo ""
echo "Container status:"
docker compose -f docker-compose.prod.yml ps

echo ""
echo "Deployed! Accessible at https://forgecadneo.neocodehub.com"
echo ""
echo "Useful commands:"
echo "  Logs:    docker compose -f docker-compose.prod.yml logs -f"
echo "  Stop:    docker compose -f docker-compose.prod.yml down"
echo "  Rebuild: docker compose -f docker-compose.prod.yml up -d --build"
