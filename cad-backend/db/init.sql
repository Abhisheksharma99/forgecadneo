-- ForgeCad Neo Database Schema (Complete)
-- Tables are prefixed with forgecad_ for shared database isolation
-- Uses gen_random_uuid() (built-in PostgreSQL 13+, no extension needed)

-- ============================================================
-- CORE TABLES
-- ============================================================

-- Users table
CREATE TABLE IF NOT EXISTS forgecad_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    is_admin BOOLEAN DEFAULT false,

    -- RBAC role: 'super_admin', 'org_admin', 'member'
    role VARCHAR(20) NOT NULL DEFAULT 'member',

    -- Account lockout
    failed_login_attempts INTEGER DEFAULT 0,
    locked_until TIMESTAMPTZ,

    -- Email verification
    verification_code VARCHAR(10),
    verification_code_expires TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMPTZ,

    subscription_tier VARCHAR(50) DEFAULT 'free',
    storage_used_bytes BIGINT DEFAULT 0,

    CONSTRAINT forgecad_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

CREATE INDEX IF NOT EXISTS idx_forgecad_users_email ON forgecad_users(email);
CREATE INDEX IF NOT EXISTS idx_forgecad_users_username ON forgecad_users(username);
CREATE INDEX IF NOT EXISTS idx_forgecad_users_created_at ON forgecad_users(created_at);

-- Refresh tokens table (for JWT refresh)
CREATE TABLE IF NOT EXISTS forgecad_refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    revoked BOOLEAN DEFAULT false,
    device_info VARCHAR(500),
    CONSTRAINT forgecad_unique_token_hash UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_refresh_tokens_user_id ON forgecad_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_refresh_tokens_expires_at ON forgecad_refresh_tokens(expires_at);

-- ============================================================
-- ORGANIZATIONS (Multi-Tenancy)
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    is_active BOOLEAN DEFAULT true,

    max_seats INTEGER NOT NULL DEFAULT 5,
    allowed_countries JSONB DEFAULT '[]'::jsonb,

    total_credits INTEGER NOT NULL DEFAULT 0,
    used_credits INTEGER NOT NULL DEFAULT 0,

    created_by UUID REFERENCES forgecad_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_organizations_slug ON forgecad_organizations(slug);

CREATE TABLE IF NOT EXISTS forgecad_organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES forgecad_organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'member',
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_org_member UNIQUE (org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_org_members_org_id ON forgecad_organization_members(org_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_org_members_user_id ON forgecad_organization_members(user_id);

CREATE TABLE IF NOT EXISTS forgecad_org_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES forgecad_organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'member',
    token VARCHAR(255) UNIQUE NOT NULL,
    invited_by UUID REFERENCES forgecad_users(id) ON DELETE SET NULL,
    accepted BOOLEAN DEFAULT false,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_org_invites_org_id ON forgecad_org_invites(org_id);

-- ============================================================
-- API KEYS
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    key_hash VARCHAR(255) UNIQUE NOT NULL,
    key_prefix VARCHAR(12) NOT NULL,
    scopes JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT true,
    last_used TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_api_keys_user_id ON forgecad_api_keys(user_id);

-- ============================================================
-- LOGIN ATTEMPTS (Account lockout tracking)
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_login_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    ip_address INET,
    success BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_login_attempts_email ON forgecad_login_attempts(email);
CREATE INDEX IF NOT EXISTS idx_forgecad_login_attempts_created_at ON forgecad_login_attempts(created_at);

-- ============================================================
-- PROJECTS & CAD SESSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    thumbnail_url VARCHAR(500),
    is_public BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT forgecad_unique_user_project_name UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_projects_user_id ON forgecad_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_projects_org_id ON forgecad_projects(org_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_projects_created_at ON forgecad_projects(created_at);

-- Drawings table (uploaded engineering drawings)
CREATE TABLE IF NOT EXISTS forgecad_drawings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    project_id UUID REFERENCES forgecad_projects(id) ON DELETE SET NULL,
    original_filename VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    processed_image_path VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    width_px INTEGER,
    height_px INTEGER,
    detection_confidence FLOAT
);

CREATE INDEX IF NOT EXISTS idx_forgecad_drawings_user_id ON forgecad_drawings(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_drawings_project_id ON forgecad_drawings(project_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_drawings_created_at ON forgecad_drawings(created_at);

-- CAD Sessions table
CREATE TABLE IF NOT EXISTS forgecad_cad_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES forgecad_users(id) ON DELETE CASCADE,
    project_id UUID REFERENCES forgecad_projects(id) ON DELETE SET NULL,
    drawing_id UUID REFERENCES forgecad_drawings(id) ON DELETE SET NULL,
    scad_code TEXT NOT NULL,
    parameters JSONB,
    chat_history JSONB,
    name VARCHAR(255),
    drawing_path VARCHAR(500),
    stl_path VARCHAR(500),
    step_path VARCHAR(500),
    intent JSONB,
    description TEXT,
    workflow_step VARCHAR(50),
    workflow_mode VARCHAR(50) DEFAULT 'hybrid',
    reference_crops JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    last_accessed TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_cad_sessions_user_id ON forgecad_cad_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_cad_sessions_project_id ON forgecad_cad_sessions(project_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_cad_sessions_drawing_id ON forgecad_cad_sessions(drawing_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_cad_sessions_updated_at ON forgecad_cad_sessions(updated_at);

-- Session History table (for undo/redo)
CREATE TABLE IF NOT EXISTS forgecad_session_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES forgecad_cad_sessions(id) ON DELETE CASCADE,
    scad_code TEXT NOT NULL,
    parameters JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    sequence_number INTEGER NOT NULL,
    CONSTRAINT forgecad_unique_session_sequence UNIQUE (session_id, sequence_number)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_session_history_session_id ON forgecad_session_history(session_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_session_history_created_at ON forgecad_session_history(created_at);

-- Exports table (track STL/STEP file generations)
CREATE TABLE IF NOT EXISTS forgecad_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    session_id UUID REFERENCES forgecad_cad_sessions(id) ON DELETE SET NULL,
    format VARCHAR(10) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_exports_user_id ON forgecad_exports(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_exports_session_id ON forgecad_exports(session_id);

-- ============================================================
-- CREDITS
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_user_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    total_credits INTEGER NOT NULL DEFAULT 3,
    used_credits INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_user_credits_user_id ON forgecad_user_credits(user_id);

CREATE TABLE IF NOT EXISTS forgecad_credit_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    transaction_type VARCHAR(50) NOT NULL,
    description VARCHAR(500),
    session_id VARCHAR(100),
    admin_user_id UUID REFERENCES forgecad_users(id) ON DELETE SET NULL,
    org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_credit_transactions_user_id ON forgecad_credit_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_credit_transactions_org_id ON forgecad_credit_transactions(org_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_credit_transactions_created_at ON forgecad_credit_transactions(created_at);

-- ============================================================
-- ACTIVITY LOG (Audit trail)
-- ============================================================

CREATE TABLE IF NOT EXISTS forgecad_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES forgecad_users(id) ON DELETE SET NULL,
    org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id UUID,
    details JSONB,
    ip_address INET,
    user_agent VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_user_id ON forgecad_activity_log(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_org_id ON forgecad_activity_log(org_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_created_at ON forgecad_activity_log(created_at);
CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_action ON forgecad_activity_log(action);

-- ============================================================
-- TRIGGERS
-- ============================================================

CREATE OR REPLACE FUNCTION forgecad_update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_forgecad_users_updated_at ON forgecad_users;
CREATE TRIGGER update_forgecad_users_updated_at BEFORE UPDATE ON forgecad_users
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_projects_updated_at ON forgecad_projects;
CREATE TRIGGER update_forgecad_projects_updated_at BEFORE UPDATE ON forgecad_projects
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_cad_sessions_updated_at ON forgecad_cad_sessions;
CREATE TRIGGER update_forgecad_cad_sessions_updated_at BEFORE UPDATE ON forgecad_cad_sessions
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_organizations_updated_at ON forgecad_organizations;
CREATE TRIGGER update_forgecad_organizations_updated_at BEFORE UPDATE ON forgecad_organizations
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_user_credits_updated_at ON forgecad_user_credits;
CREATE TRIGGER update_forgecad_user_credits_updated_at BEFORE UPDATE ON forgecad_user_credits
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

-- ============================================================
-- TABLE COMMENTS
-- ============================================================

COMMENT ON TABLE forgecad_users IS 'User accounts with RBAC roles and lockout protection';
COMMENT ON TABLE forgecad_refresh_tokens IS 'JWT refresh tokens for session management';
COMMENT ON TABLE forgecad_organizations IS 'Multi-tenant organizations with seat limits and geofencing';
COMMENT ON TABLE forgecad_organization_members IS 'Organization membership with role assignment';
COMMENT ON TABLE forgecad_org_invites IS 'Pending org invitations with token-based acceptance';
COMMENT ON TABLE forgecad_api_keys IS 'API keys for programmatic access (SHA-256 hashed)';
COMMENT ON TABLE forgecad_login_attempts IS 'Login attempt tracking for account lockout';
COMMENT ON TABLE forgecad_projects IS 'Project containers for organizing CAD sessions';
COMMENT ON TABLE forgecad_drawings IS 'Uploaded engineering drawings (source images/PDFs)';
COMMENT ON TABLE forgecad_cad_sessions IS 'CAD modeling sessions with OpenSCAD code and parameters';
COMMENT ON TABLE forgecad_session_history IS 'Version history for undo/redo functionality';
COMMENT ON TABLE forgecad_exports IS 'Generated export files (STL, STEP, etc.)';
COMMENT ON TABLE forgecad_user_credits IS 'Per-user credit balance';
COMMENT ON TABLE forgecad_credit_transactions IS 'Credit transaction ledger';
COMMENT ON TABLE forgecad_activity_log IS 'Audit trail of user actions';

-- ============================================================
-- MIGRATION HELPERS (safe for existing databases)
-- ============================================================

DO $$
BEGIN
    -- Add new columns to users if missing
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'member' NOT NULL;
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS verification_code VARCHAR(10);
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS verification_code_expires TIMESTAMPTZ;

    -- Add org_id to related tables if missing
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='forgecad_projects' AND column_name='org_id') THEN
        ALTER TABLE forgecad_projects ADD COLUMN org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='forgecad_credit_transactions' AND column_name='org_id') THEN
        ALTER TABLE forgecad_credit_transactions ADD COLUMN org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='forgecad_activity_log' AND column_name='org_id') THEN
        ALTER TABLE forgecad_activity_log ADD COLUMN org_id UUID REFERENCES forgecad_organizations(id) ON DELETE SET NULL;
    END IF;

    -- Add cad session columns if missing
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS drawing_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS stl_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS step_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS intent JSONB;
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS description TEXT;
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS workflow_step VARCHAR(50);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS workflow_mode VARCHAR(50) DEFAULT 'hybrid';
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS reference_crops JSONB DEFAULT '[]'::jsonb;
    ALTER TABLE forgecad_cad_sessions ALTER COLUMN user_id DROP NOT NULL;

    -- Extended profile columns on users
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS company VARCHAR(255);
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS job_title VARCHAR(255);
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false;
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES forgecad_users(id) ON DELETE SET NULL;
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS password_reset_token VARCHAR(255);
    ALTER TABLE forgecad_users ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMPTZ;

    -- Organization permission controls
    ALTER TABLE forgecad_organizations ADD COLUMN IF NOT EXISTS can_admin_create_users BOOLEAN DEFAULT false;
    ALTER TABLE forgecad_organizations ADD COLUMN IF NOT EXISTS can_admin_make_admins BOOLEAN DEFAULT false;
    ALTER TABLE forgecad_organizations ADD COLUMN IF NOT EXISTS allowed_features JSONB DEFAULT '[]'::jsonb;
    ALTER TABLE forgecad_organizations ADD COLUMN IF NOT EXISTS initial_credits INTEGER DEFAULT 3;

    -- Migrate existing admin users to super_admin role
    UPDATE forgecad_users SET role = 'super_admin' WHERE is_admin = true AND role = 'member';
END $$;
