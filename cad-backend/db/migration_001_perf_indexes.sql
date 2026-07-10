-- ForgeCad Neo — Performance indexes (PERF.3)
-- How to run: psql against prod outside a transaction block
--   psql "$DATABASE_URL" -f db/migration_001_perf_indexes.sql
-- Note: CREATE INDEX CONCURRENTLY cannot run inside a transaction block (BEGIN/COMMIT).
-- Run this file directly with psql — do NOT wrap it in BEGIN/COMMIT.
-- Both statements are idempotent via IF NOT EXISTS.

-- Composite index for the refinement-allowance query in credit_service.py
-- Covers: WHERE user_id = $1 AND session_id = $2 AND transaction_type IN (...)
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_credit_tx_user_session_type
    ON forgecad_credit_transactions (user_id, session_id, transaction_type);

-- Composite index for session list queries
-- Covers: WHERE user_id = $1 ORDER BY created_at DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_cad_sessions_user_created
    ON forgecad_cad_sessions (user_id, created_at);
