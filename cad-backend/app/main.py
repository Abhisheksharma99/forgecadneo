"""
FastAPI application entry point.
Backend-first CAD geometry engine with OCCT.
"""
from dotenv import load_dotenv
import os
import asyncio
import logging
from contextlib import asynccontextmanager

# Load environment variables from .env file (if it exists)
load_dotenv()

from fastapi import FastAPI, Request as FastAPIRequest
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response as StarletteResponse

# Import configuration and database
from app.core.config import settings, validate_payment_configuration
from app.core.database import init_db, engine
from app.middleware.rate_limit import limiter, rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

logger = logging.getLogger(__name__)

# Import routers
from app.api.auth import router as auth_router
from app.api.geometry import router as geometry_router
from app.api.ocr import router as ocr_router
from app.api.correct_flow_api import router as correct_flow_router
from app.api.visualization_api import router as visualization_router
from app.api.hybrid_api import router as hybrid_router
from app.api.credits import router as credits_router
from app.api.payments import router as payments_router
from app.api.admin import router as admin_router
from app.api.organizations import router as orgs_router
from app.api.api_keys import router as api_keys_router
from app.api.contact import router as contact_router
from app.api.viewer import router as viewer_router
from app.api.outreach import router as outreach_router
from app.api.retention import router as retention_router
from app.api.unsubscribe import router as unsubscribe_router
from app.api.drawings import router as drawings_router
from app.api.cam import router as cam_router
from app.middleware.geofence import GeofenceMiddleware


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown lifecycle"""
    # Startup
    db_host = settings.DATABASE_URL.split("@")[-1] if "@" in settings.DATABASE_URL else "local"
    logger.info(f"Starting ForgeCad Neo...")
    logger.info(f"Database: {db_host}")
    logger.info(f"JWT: Configured ({settings.JWT_ALGORITHM})")
    logger.info(f"CORS: {settings.BACKEND_CORS_ORIGINS}")

    payment_config_issues = validate_payment_configuration()
    for issue in payment_config_issues:
        logger.warning("Payment config: %s", issue)

    init_db()
    logger.info("Database initialized")

    # Check for expired subscriptions on startup
    try:
        from app.core.database import SessionLocal  # Also used by retention scheduler below
        from app.services.payment_service import check_expired_subscriptions
        db = SessionLocal()
        try:
            expired = check_expired_subscriptions(db)
            if expired:
                logger.info(f"Expired {expired} stale subscriptions on startup")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"Subscription expiry check failed: {e}")

    # Start retention email scheduler (runs every hour)
    async def _retention_scheduler():
        """Background task: run retention email batch every hour."""
        from app.core.database import SessionLocal as _SL
        await asyncio.sleep(60)  # Wait 1 min after startup before first run
        while True:
            try:
                db = _SL()
                try:
                    from app.services.retention_email_service import process_retention_emails
                    result = await process_retention_emails(db)
                    total = sum(v for k, v in result.items() if k != "errors")
                    if total > 0 or result.get("errors", 0) > 0:
                        logger.info(f"Retention scheduler: {result}")
                finally:
                    db.close()
            except Exception as e:
                logger.error(f"Retention scheduler error: {e}")
            await asyncio.sleep(3600)  # Run every hour

    scheduler_task = asyncio.create_task(_retention_scheduler())
    logger.info("Retention email scheduler started (hourly)")

    # Start upload directory cleanup (runs every 6h, removes files older than 48h)
    async def _upload_cleanup():
        """Background task: delete stale uploaded files from UPLOAD_DIR."""
        upload_dir = settings.UPLOAD_DIR
        await asyncio.sleep(300)  # Wait 5 min after startup before first run
        while True:
            try:
                now = __import__("time").time()
                cutoff = now - 48 * 3600
                if os.path.isdir(upload_dir):
                    removed = 0
                    for fname in os.listdir(upload_dir):
                        fpath = os.path.join(upload_dir, fname)
                        try:
                            if os.path.isfile(fpath) and os.path.getmtime(fpath) < cutoff:
                                os.unlink(fpath)
                                removed += 1
                        except OSError:
                            pass
                    if removed:
                        logger.info("Upload cleanup: removed %d files older than 48h from %s", removed, upload_dir)
            except Exception as e:
                logger.error("Upload cleanup error: %s", e)
            await asyncio.sleep(6 * 3600)

    upload_cleanup_task = asyncio.create_task(_upload_cleanup())
    logger.info("Upload cleanup task started (every 6h, 48h TTL, dir=%s)", settings.UPLOAD_DIR)

    yield

    # Shutdown
    scheduler_task.cancel()
    upload_cleanup_task.cancel()
    engine.dispose()
    logger.info("Database connections closed")


# Create FastAPI application
app = FastAPI(
    title="ForgeCadNeo Geometry Engine",
    description="Production-grade B-Rep CAD kernel using OpenCASCADE with OCR dimension extraction",
    version="2.0.0",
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

# CORS configuration from settings — hardened
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Request-ID"],
)

# Register API routes
app.include_router(auth_router)  # Authentication endpoints
app.include_router(credits_router)  # Credit system
app.include_router(payments_router)  # Payments & subscriptions
app.include_router(admin_router)  # Admin panel
app.include_router(orgs_router)  # Organization management
app.include_router(api_keys_router)  # API key management
app.include_router(cam_router)  # CAM: tool libraries and milling G-code
app.include_router(hybrid_router)  # NeoCad-style hybrid approach
app.include_router(correct_flow_router)
app.include_router(visualization_router)
app.include_router(geometry_router)
app.include_router(ocr_router)
app.include_router(contact_router)  # Public contact form
app.include_router(viewer_router)  # Free CAD viewer (public, lead gen)
app.include_router(outreach_router)  # Admin outreach campaigns
app.include_router(retention_router)  # Automated retention email system
app.include_router(unsubscribe_router)  # Public unsubscribe (no auth)
app.include_router(drawings_router)  # 3D→2D deterministic drawing generation


@app.get("/")
async def root():
    """Root endpoint with API information"""
    return {
        "service": "ForgeCadNeo - AI-Assisted CAD Reconstruction",
        "version": "2.0.0",
        "status": "operational",
        "documentation": "/docs",
        "apis": {
            "hybrid": "/api/hybrid",
            "correct_flow": "/api/correct-flow",
            "visualization": "/api/visualize",
            "geometry": "/api/geometry",
            "ocr": "/api/ocr"
        },
        "workflow": "7-step AI-assisted CAD reconstruction with human verification",
        "capabilities": {
            "ai_vision": "GPT-4 Vision for view detection and dimension extraction",
            "geometry_kernel": "OpenCASCADE (pythonOCC) for parametric CAD",
            "features": ["revolve", "extrude", "holes", "fillets", "chamfers"],
            "export_formats": ["STEP AP214", "IGES 5.3", "STL"],
            "ocr": "Tesseract + OpenCV preprocessing"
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
