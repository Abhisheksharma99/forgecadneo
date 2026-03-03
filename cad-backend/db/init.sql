-- ForgeCad Neo Database Schema
-- Tables are prefixed with forgecad_ for shared database isolation
-- Uses gen_random_uuid() (built-in PostgreSQL 13+, no extension needed)

-- Users table
CREATE TABLE IF NOT EXISTS forgecad_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    is_active BOOLEAN DEFAULT true,
    is_verified BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE,
    subscription_tier VARCHAR(50) DEFAULT 'free',
    storage_used_bytes BIGINT DEFAULT 0,
    is_admin BOOLEAN DEFAULT false,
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
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    revoked BOOLEAN DEFAULT false,
    device_info VARCHAR(500),
    CONSTRAINT forgecad_unique_token_hash UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_refresh_tokens_user_id ON forgecad_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_refresh_tokens_expires_at ON forgecad_refresh_tokens(expires_at);

-- Projects table (collection of related sessions)
CREATE TABLE IF NOT EXISTS forgecad_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES forgecad_users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    thumbnail_url VARCHAR(500),
    is_public BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT forgecad_unique_user_project_name UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_forgecad_projects_user_id ON forgecad_projects(user_id);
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_accessed TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Migration: add columns to existing forgecad_cad_sessions tables
DO $$
BEGIN
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS drawing_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS stl_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS step_path VARCHAR(500);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS intent JSONB;
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS description TEXT;
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS workflow_step VARCHAR(50);
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS workflow_mode VARCHAR(50) DEFAULT 'hybrid';
    ALTER TABLE forgecad_cad_sessions ADD COLUMN IF NOT EXISTS reference_crops JSONB DEFAULT '[]'::jsonb;
    -- Allow sessions without a user (e.g. detailed workflow creates sessions before auth)
    ALTER TABLE forgecad_cad_sessions ALTER COLUMN user_id DROP NOT NULL;
END $$;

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_exports_user_id ON forgecad_exports(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_exports_session_id ON forgecad_exports(session_id);

-- Activity Log (audit trail)
CREATE TABLE IF NOT EXISTS forgecad_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES forgecad_users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id UUID,
    details JSONB,
    ip_address INET,
    user_agent VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_user_id ON forgecad_activity_log(user_id);
CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_created_at ON forgecad_activity_log(created_at);
CREATE INDEX IF NOT EXISTS idx_forgecad_activity_log_action ON forgecad_activity_log(action);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION forgecad_update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
DROP TRIGGER IF EXISTS update_forgecad_users_updated_at ON forgecad_users;
CREATE TRIGGER update_forgecad_users_updated_at BEFORE UPDATE ON forgecad_users
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_projects_updated_at ON forgecad_projects;
CREATE TRIGGER update_forgecad_projects_updated_at BEFORE UPDATE ON forgecad_projects
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

DROP TRIGGER IF EXISTS update_forgecad_cad_sessions_updated_at ON forgecad_cad_sessions;
CREATE TRIGGER update_forgecad_cad_sessions_updated_at BEFORE UPDATE ON forgecad_cad_sessions
    FOR EACH ROW EXECUTE FUNCTION forgecad_update_updated_at_column();

-- Table comments
COMMENT ON TABLE forgecad_users IS 'ForgeCad: User accounts with authentication credentials';
COMMENT ON TABLE forgecad_refresh_tokens IS 'ForgeCad: JWT refresh tokens for maintaining user sessions';
COMMENT ON TABLE forgecad_projects IS 'ForgeCad: Project containers for organizing CAD sessions';
COMMENT ON TABLE forgecad_drawings IS 'ForgeCad: Uploaded engineering drawings (source images/PDFs)';
COMMENT ON TABLE forgecad_cad_sessions IS 'ForgeCad: CAD modeling sessions with OpenSCAD code and parameters';
COMMENT ON TABLE forgecad_session_history IS 'ForgeCad: Version history for undo/redo functionality';
COMMENT ON TABLE forgecad_exports IS 'ForgeCad: Generated export files (STL, STEP, etc.)';
COMMENT ON TABLE forgecad_activity_log IS 'ForgeCad: Audit trail of user actions';

-- Create default admin user
INSERT INTO forgecad_users (email, username, password_hash, full_name, is_verified, subscription_tier, is_admin)
VALUES (
    'forgecad@neocodehub.com',
    'forgecad-admin',
    '$2b$12$hq5EAD0qNRAYjgdrjIae9Ot9kjJSeml40TPruSJVdII48TBzU8sfi',
    'ForgeCad Admin',
    true,
    'enterprise',
    true
) ON CONFLICT (email) DO NOTHING;

-- Insert sample project for admin
INSERT INTO forgecad_projects (user_id, name, description, is_public)
SELECT
    id,
    'Sample Project',
    'Default project for testing',
    false
FROM forgecad_users WHERE email = 'forgecad@neocodehub.com'
ON CONFLICT DO NOTHING;
