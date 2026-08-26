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
    "pool_recycle": 600,  # Recycle connections after 10 minutes (LLM calls can take 5+ min)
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
    from app.models import organization, api_key, login_attempt, error_log, payment
    from app.models import outreach, email_event, generation_event

    try:
        # Verify connection to the remote database
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1"))
            result.close()
        logger.info("Database connection verified successfully")

        # Create tables if they don't exist (idempotent)
        Base.metadata.create_all(bind=engine)
        logger.info("Database schema validated")

        # Ensure new columns exist (safe migration for existing databases)
        with engine.connect() as conn:
            col_check = conn.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'forgecad_users' AND column_name = 'is_admin'"
            ))
            if col_check.fetchone() is None:
                conn.execute(text("ALTER TABLE forgecad_users ADD COLUMN is_admin BOOLEAN DEFAULT false"))
                conn.commit()
                logger.info("Added is_admin column to forgecad_users")

        # Ensure role column exists
        with engine.connect() as conn:
            col_check = conn.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'forgecad_users' AND column_name = 'role'"
            ))
            if col_check.fetchone() is None:
                conn.execute(text("ALTER TABLE forgecad_users ADD COLUMN role VARCHAR(20) DEFAULT 'member' NOT NULL"))
                conn.execute(text("UPDATE forgecad_users SET role = 'super_admin' WHERE is_admin = true"))
                conn.commit()
                logger.info("Added role column and migrated admin users")

        # Ensure lockout columns exist
        with engine.connect() as conn:
            col_check = conn.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'forgecad_users' AND column_name = 'failed_login_attempts'"
            ))
            if col_check.fetchone() is None:
                conn.execute(text("ALTER TABLE forgecad_users ADD COLUMN failed_login_attempts INTEGER DEFAULT 0"))
                conn.execute(text("ALTER TABLE forgecad_users ADD COLUMN locked_until TIMESTAMPTZ"))
                conn.commit()
                logger.info("Added lockout columns to forgecad_users")

        # Ensure extended profile + password reset columns exist on users
        for col, col_def in [
            ("phone", "VARCHAR(20)"),
            ("company", "VARCHAR(255)"),
            ("job_title", "VARCHAR(255)"),
            ("must_change_password", "BOOLEAN DEFAULT false"),
            ("password_reset_token", "VARCHAR(255)"),
            ("password_reset_expires", "TIMESTAMPTZ"),
            ("openrouter_key_encrypted", "TEXT"),
            ("openrouter_key_last4", "VARCHAR(8)"),
        ]:
            with engine.connect() as conn:
                col_check = conn.execute(text(
                    f"SELECT column_name FROM information_schema.columns "
                    f"WHERE table_name = 'forgecad_users' AND column_name = '{col}'"
                ))
                if col_check.fetchone() is None:
                    conn.execute(text(f"ALTER TABLE forgecad_users ADD COLUMN {col} {col_def}"))
                    conn.commit()
                    logger.info(f"Added {col} column to forgecad_users")

        # Ensure created_by FK on users (special handling for FK)
        with engine.connect() as conn:
            col_check = conn.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'forgecad_users' AND column_name = 'created_by'"
            ))
            if col_check.fetchone() is None:
                conn.execute(text(
                    "ALTER TABLE forgecad_users ADD COLUMN created_by UUID REFERENCES forgecad_users(id) ON DELETE SET NULL"
                ))
                conn.commit()
                logger.info("Added created_by column to forgecad_users")

        # Ensure org permission columns exist
        for col, col_def in [
            ("can_admin_create_users", "BOOLEAN DEFAULT false"),
            ("can_admin_make_admins", "BOOLEAN DEFAULT false"),
            ("allowed_features", "JSONB DEFAULT '[]'::jsonb"),
            ("initial_credits", "INTEGER DEFAULT 3"),
        ]:
            with engine.connect() as conn:
                col_check = conn.execute(text(
                    f"SELECT column_name FROM information_schema.columns "
                    f"WHERE table_name = 'forgecad_organizations' AND column_name = '{col}'"
                ))
                if col_check.fetchone() is None:
                    conn.execute(text(f"ALTER TABLE forgecad_organizations ADD COLUMN {col} {col_def}"))
                    conn.commit()
                    logger.info(f"Added {col} column to forgecad_organizations")

        # Ensure org_id columns exist on related tables
        for tbl, col in [
            ("forgecad_credit_transactions", "org_id"),
            ("forgecad_activity_log", "org_id"),
            ("forgecad_projects", "org_id"),
        ]:
            with engine.connect() as conn:
                col_check = conn.execute(text(
                    f"SELECT column_name FROM information_schema.columns "
                    f"WHERE table_name = '{tbl}' AND column_name = '{col}'"
                ))
                if col_check.fetchone() is None:
                    conn.execute(text(
                        f"ALTER TABLE {tbl} ADD COLUMN {col} UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL"
                    ))
                    conn.commit()
                    logger.info(f"Added {col} column to {tbl}")

        # Seed super admin from env vars (replaces hardcoded admin)
        _seed_super_admin()
    except Exception as e:
        logger.error(f"Database initialization failed: {e}")
        raise


def _seed_super_admin():
    """Seed super admin from env vars. Also ensures the legacy hardcoded admin has correct role."""
    from passlib.context import CryptContext
    pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

    try:
        # Ensure legacy admin (if exists) has super_admin role
        with engine.connect() as conn:
            conn.execute(text(
                "UPDATE forgecad_users SET role = 'super_admin' WHERE is_admin = true AND role != 'super_admin'"
            ))
            conn.commit()

        # Seed from env vars if configured
        admin_email = settings.SUPER_ADMIN_EMAIL
        admin_password = settings.SUPER_ADMIN_PASSWORD

        if not admin_email or not admin_password:
            return

        with engine.connect() as conn:
            existing = conn.execute(text(
                "SELECT id FROM forgecad_users WHERE email = :email"
            ), {"email": admin_email})
            if existing.fetchone() is None:
                hashed = pwd_context.hash(admin_password)
                conn.execute(text(
                    "INSERT INTO forgecad_users "
                    "(email, username, password_hash, full_name, is_verified, subscription_tier, is_admin, role) "
                    "VALUES (:email, :username, :hash, 'Super Admin', true, 'enterprise', true, 'super_admin')"
                ), {"email": admin_email, "username": admin_email.split("@")[0], "hash": hashed})
                conn.commit()
                logger.info(f"Super admin created: {admin_email}")
    except Exception as e:
        logger.error(f"Super admin seed failed: {e}")
