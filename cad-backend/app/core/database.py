"""
PostgreSQL database connection and session management
"""
import logging
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session
from typing import Generator
from app.core.config import settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy models"""
    pass


# Engine configuration - adjust pool settings based on environment
_pool_kwargs = {
    "pool_pre_ping": True,
    "pool_size": 5 if settings.ENVIRONMENT == "development" else 10,
    "max_overflow": 10 if settings.ENVIRONMENT == "development" else 20,
    "pool_recycle": 1800,  # Recycle connections after 30 minutes
    "echo": False,  # Disable SQL echo (noisy in shared DB)
}

engine = create_engine(settings.DATABASE_URL, **_pool_kwargs)

# Session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    """
    Dependency for FastAPI endpoints to get database session.

    Usage:
        @router.get("/items")
        def get_items(db: Session = Depends(get_db)):
            items = db.query(Item).all()
            return items
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """
    Initialize database - validate connection and ensure tables exist.
    Tables are created via SQL migration on the remote DB, so this
    primarily serves as a startup health check.
    """
    # Import all models to register them with Base.metadata
    from app.models import user, session, project, drawing, export, activity, credit

    try:
        # Verify connection to the remote database
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1"))
            result.close()
        logger.info("Database connection verified successfully")

        # Create tables if they don't exist (idempotent)
        Base.metadata.create_all(bind=engine)
        logger.info("Database schema validated")

        # Ensure is_admin column exists (for databases created before this column was added)
        with engine.connect() as conn:
            col_check = conn.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'forgecad_users' AND column_name = 'is_admin'"
            ))
            if col_check.fetchone() is None:
                conn.execute(text("ALTER TABLE forgecad_users ADD COLUMN is_admin BOOLEAN DEFAULT false"))
                conn.commit()
                logger.info("Added is_admin column to forgecad_users")

        # Seed default admin user if not present
        with engine.connect() as conn:
            admin_check = conn.execute(text(
                "SELECT id FROM forgecad_users WHERE email = 'forgecad@neocodehub.com'"
            ))
            if admin_check.fetchone() is None:
                conn.execute(text(
                    "INSERT INTO forgecad_users "
                    "(email, username, password_hash, full_name, is_verified, subscription_tier, is_admin) "
                    "VALUES ('forgecad@neocodehub.com', 'forgecad-admin', "
                    "'$2b$12$hq5EAD0qNRAYjgdrjIae9Ot9kjJSeml40TPruSJVdII48TBzU8sfi', "
                    "'ForgeCad Admin', true, 'enterprise', true)"
                ))
                conn.commit()
                logger.info("Default admin user created: forgecad@neocodehub.com")
    except Exception as e:
        logger.error(f"Database initialization failed: {e}")
        raise
