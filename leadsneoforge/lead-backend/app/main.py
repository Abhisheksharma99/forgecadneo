"""
LeadsNeoForge Backend - Lead Generation & Free CAD Viewer API
Extracted from ForgeCadNeo for standalone lead generation.
"""
from dotenv import load_dotenv
import os
import logging
from contextlib import asynccontextmanager

# Load environment variables from .env file (if it exists)
load_dotenv()

from fastapi import FastAPI, Request as FastAPIRequest
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response as StarletteResponse

# Import configuration and database
from app.core.config import settings
from app.core.database import init_db, engine
from app.middleware.rate_limit import limiter, rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

logger = logging.getLogger(__name__)

# Import routers
from app.api.contact import router as contact_router
from app.api.viewer import router as viewer_router
from app.middleware.geofence import GeofenceMiddleware


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown lifecycle"""
    # Startup
    db_host = settings.DATABASE_URL.split("@")[-1] if "@" in settings.DATABASE_URL else "local"
    logger.info(f"Starting LeadsNeoForge...")
    logger.info(f"Database: {db_host}")
    logger.info(f"CORS: {settings.BACKEND_CORS_ORIGINS}")

    init_db()
    logger.info("Database initialized")

    yield

    # Shutdown
    engine.dispose()
    logger.info("Database connections closed")


# Create FastAPI application
app = FastAPI(
    title="LeadsNeoForge - Lead Generation & CAD Viewer",
    description="Lead generation backend with free CAD viewer funnel and contact form",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Security headers middleware
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: FastAPIRequest, call_next):
        response: StarletteResponse = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if settings.COOKIE_SECURE:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

# Rate limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(GeofenceMiddleware)

# CORS configuration from settings
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Request-ID"],
)

# Register API routes
app.include_router(contact_router)  # Public contact form
app.include_router(viewer_router)   # Free CAD viewer (public, lead gen)


@app.get("/")
async def root():
    """Root endpoint with API information"""
    return {
        "service": "LeadsNeoForge - Lead Generation & CAD Viewer",
        "version": "1.0.0",
        "status": "operational",
        "documentation": "/docs",
        "apis": {
            "viewer": "/api/viewer",
            "contact": "/api/contact",
        },
        "capabilities": {
            "lead_capture": "Capture leads from free CAD viewer",
            "contact_form": "Public contact form with Brevo email",
            "cad_viewer": "Free CAD viewer with STL/STEP support",
            "cad_operations": "Boolean, hole, fillet, chamfer, shell, mirror, scale",
        }
    }


@app.get("/health")
async def health():
    """Health check endpoint"""
    # Check OCCT
    try:
        from OCC.Core.gp import gp_Pnt
        gp_Pnt(0, 0, 0)
        occt_status = "available"
    except Exception as e:
        occt_status = f"error: {str(e)}"

    # Check database
    try:
        from sqlalchemy import text
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_status = "connected"
    except Exception as e:
        db_status = f"error: {str(e)}"

    return {
        "status": "healthy" if db_status == "connected" else "degraded",
        "occt": occt_status,
        "database": db_status,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
