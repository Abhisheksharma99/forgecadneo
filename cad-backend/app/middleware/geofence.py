"""
Geofencing middleware — restricts access based on IP country.
Uses MaxMind GeoLite2-Country database.
Graceful fallback: if DB not found, logs warning and allows all traffic.
"""
import logging
from pathlib import Path
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from fastapi import Request

from app.core.config import settings

logger = logging.getLogger(__name__)

_geoip_reader = None
_geoip_failed = False


def _get_reader():
    """Lazy-load the GeoIP reader. Returns None if unavailable."""
    global _geoip_reader, _geoip_failed

    if _geoip_failed:
        return None

    if _geoip_reader is not None:
        return _geoip_reader

    db_path = Path(settings.GEOIP_DB_PATH)
    if not db_path.exists():
        logger.warning(f"GeoIP database not found at {db_path} — geofencing disabled")
        _geoip_failed = True
        return None

    try:
        import geoip2.database
        _geoip_reader = geoip2.database.Reader(str(db_path))
        logger.info(f"GeoIP database loaded from {db_path}")
        return _geoip_reader
    except Exception as e:
        logger.warning(f"Failed to load GeoIP database: {e} — geofencing disabled")
        _geoip_failed = True
        return None


def resolve_country(ip: str) -> str | None:
    """Resolve an IP address to a 2-letter country code, or None."""
    reader = _get_reader()
    if not reader:
        return None

    try:
        response = reader.country(ip)
        return response.country.iso_code
    except Exception:
        return None


class GeofenceMiddleware(BaseHTTPMiddleware):
    """
    Middleware that checks geofence restrictions for org users.
    Stores resolved country in request.state.geo_country for logging.

    Skip for:
    - Health endpoints
    - Unauthenticated routes (handled by auth deps anyway)
    - If GeoIP DB is not available
    """

    # Paths that skip geofencing
    SKIP_PATHS = {"/health", "/docs", "/redoc", "/openapi.json", "/"}

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # Skip public/health endpoints
        if path in self.SKIP_PATHS or path.endswith("/health"):
            return await call_next(request)

        # Resolve country from IP
        client_ip = request.client.host if request.client else None
        country = resolve_country(client_ip) if client_ip else None
        request.state.geo_country = country

        # Geofence check is done in the credit dependency / org service
        # This middleware just resolves the country code for use later
        return await call_next(request)
