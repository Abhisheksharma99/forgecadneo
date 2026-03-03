"""
Persistent Session Storage using SQLite

This replaces the in-memory session dict with a database that survives server restarts.
Mimics NeoCad's approach (they use Supabase PostgreSQL, we use SQLite for simplicity).
"""

import sqlite3
import json
import os
from typing import Dict, Any, Optional, List
from datetime import datetime
from pathlib import Path
import threading

# Thread-local storage for database connections
_local = threading.local()


class SessionStore:
    """
    Persistent session storage using SQLite.

    Schema:
    - sessions: Core session data
    - session_files: File paths associated with sessions
    - session_history: Code history for undo
    """

    def __init__(self, db_path: str = "sessions.db"):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        """Get a thread-local database connection"""
        if not hasattr(_local, 'connection') or _local.connection is None:
            _local.connection = sqlite3.connect(self.db_path, check_same_thread=False)
            _local.connection.row_factory = sqlite3.Row  # Access columns by name
        return _local.connection

    def _init_db(self):
        """Initialize database schema"""
        conn = self._get_connection()
        cursor = conn.cursor()

        # Sessions table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                user_id TEXT,
                scad_code TEXT NOT NULL,
                parameters TEXT,  -- JSON
                drawing_path TEXT,
                stl_path TEXT,
                step_path TEXT,
                chat_history TEXT,  -- JSON
                intent TEXT,  -- JSON (if available)
                description TEXT,
                workflow_step TEXT,  -- Current step in workflow (e.g., 'step1', 'step2', 'hybrid_preview')
                workflow_mode TEXT,  -- 'hybrid' or 'detailed'
                reference_crops TEXT,  -- JSON array of crop paths/metadata
                created_at TEXT NOT NULL,
                updated_at TEXT
            )
        """)

        # Add missing columns to existing databases (schema migration)
        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN workflow_step TEXT")
            print("[SessionStore] Added workflow_step column")
        except:
            pass  # Column already exists

        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN workflow_mode TEXT")
            print("[SessionStore] Added workflow_mode column")
        except:
            pass  # Column already exists

        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN reference_crops TEXT")
            print("[SessionStore] Added reference_crops column")
        except:
            pass  # Column already exists

        try:
            cursor.execute("ALTER TABLE sessions ADD COLUMN user_id TEXT")
            print("[SessionStore] Added user_id column")
        except:
            pass  # Column already exists

        # Session history table (for undo)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS session_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                code TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions (session_id) ON DELETE CASCADE
            )
        """)

        # Indexes
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_sessions_created
            ON sessions(created_at DESC)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_history_session
            ON session_history(session_id, timestamp DESC)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_sessions_user_id
            ON sessions(user_id, created_at DESC)
        """)

        conn.commit()
        print(f"[SessionStore] Database initialized at {self.db_path}")

    def create_session(
        self,
        session_id: str,
        scad_code: str,
        parameters: List[Dict[str, Any]],
        drawing_path: Optional[str] = None,
        stl_path: Optional[str] = None,
        step_path: Optional[str] = None,
        description: Optional[str] = None,
        intent: Optional[Dict[str, Any]] = None,
        chat_history: Optional[List[Dict]] = None,
        workflow_step: Optional[str] = None,
        workflow_mode: Optional[str] = "hybrid",
        reference_crops: Optional[List[Dict[str, Any]]] = None,
        user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Create a new session"""
        conn = self._get_connection()
        cursor = conn.cursor()

        now = datetime.now().isoformat()

        try:
            cursor.execute("""
                INSERT INTO sessions (
                    session_id, user_id, scad_code, parameters, drawing_path,
                    stl_path, step_path,
                    description, intent, created_at, chat_history,
                    workflow_step, workflow_mode, reference_crops
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                session_id,
                user_id,
                scad_code,
                json.dumps(parameters),
                drawing_path,
                stl_path,
                step_path,
                description,
                json.dumps(intent) if intent else None,
                now,
                json.dumps(chat_history if chat_history else []),
                workflow_step,
                workflow_mode,
                json.dumps(reference_crops if reference_crops else [])
            ))

            conn.commit()
            print(f"[SessionStore] ✅ Created and committed session {session_id}")

        except Exception as e:
            print(f"[SessionStore] ❌ ERROR creating session {session_id}: {e}")
            raise

        return self.get_session(session_id)

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Get session by ID"""
        conn = self._get_connection()
        cursor = conn.cursor()

        cursor.execute("""
            SELECT * FROM sessions WHERE session_id = ?
        """, (session_id,))

        row = cursor.fetchone()

        if not row:
            return None

        # Handle potentially missing columns gracefully
        row_dict = dict(row)

        return {
            "session_id": row_dict.get("session_id"),
            "user_id": row_dict.get("user_id"),
            "scad_code": row_dict.get("scad_code"),
            "parameters": json.loads(row_dict.get("parameters", "[]")) if row_dict.get("parameters") else [],
            "drawing_path": row_dict.get("drawing_path"),
            "stl_path": row_dict.get("stl_path"),
            "step_path": row_dict.get("step_path"),
            "chat_history": json.loads(row_dict.get("chat_history", "[]")) if row_dict.get("chat_history") else [],
            "intent": json.loads(row_dict.get("intent")) if row_dict.get("intent") else None,
            "description": row_dict.get("description"),
            "workflow_step": row_dict.get("workflow_step"),
            "workflow_mode": row_dict.get("workflow_mode", "hybrid"),
            "reference_crops": json.loads(row_dict.get("reference_crops", "[]")) if row_dict.get("reference_crops") else [],
            "created_at": row_dict.get("created_at"),
            "updated_at": row_dict.get("updated_at")
        }

    def update_session(
        self,
        session_id: str,
        **updates
    ) -> None:
        """
        Update session fields.

        Args:
            session_id: Session to update
            **updates: Fields to update (scad_code, parameters, chat_history, etc.)
        """
        conn = self._get_connection()
        cursor = conn.cursor()

        # Build SET clause
        set_parts = []
        values = []

        for key, value in updates.items():
            if key in ["parameters", "chat_history", "intent", "reference_crops"] and value is not None:
                # JSON fields
                set_parts.append(f"{key} = ?")
                values.append(json.dumps(value))
            else:
                set_parts.append(f"{key} = ?")
                values.append(value)

        # Always update updated_at
        set_parts.append("updated_at = ?")
        values.append(datetime.now().isoformat())

        values.append(session_id)

        query = f"""
            UPDATE sessions
            SET {', '.join(set_parts)}
            WHERE session_id = ?
        """

        cursor.execute(query, values)
        conn.commit()

        print(f"[SessionStore] Updated session {session_id}: {list(updates.keys())}")

    def add_to_history(
        self,
        session_id: str,
        code: str
    ) -> None:
        """Add code to session history for undo"""
        conn = self._get_connection()
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO session_history (session_id, code, timestamp)
            VALUES (?, ?, ?)
        """, (session_id, code, datetime.now().isoformat()))

        conn.commit()

        print(f"[SessionStore] Added history entry for session {session_id}")

    def get_history(
        self,
        session_id: str,
        limit: int = 10
    ) -> List[Dict[str, Any]]:
        """Get code history for a session"""
        conn = self._get_connection()
        cursor = conn.cursor()

        cursor.execute("""
            SELECT code, timestamp
            FROM session_history
            WHERE session_id = ?
            ORDER BY timestamp DESC
            LIMIT ?
        """, (session_id, limit))

        rows = cursor.fetchall()

        return [
            {"code": row["code"], "timestamp": row["timestamp"]}
            for row in rows
        ]

    def pop_history(
        self,
        session_id: str
    ) -> Optional[str]:
        """Pop the most recent history entry (for undo)"""
        conn = self._get_connection()
        cursor = conn.cursor()

        # Get the most recent entry
        cursor.execute("""
            SELECT id, code
            FROM session_history
            WHERE session_id = ?
            ORDER BY timestamp DESC
            LIMIT 1
        """, (session_id,))

        row = cursor.fetchone()

        if not row:
            return None

        code = row["code"]
        entry_id = row["id"]

        # Delete it
        cursor.execute("""
            DELETE FROM session_history WHERE id = ?
        """, (entry_id,))

        conn.commit()

        print(f"[SessionStore] Popped history entry {entry_id} for session {session_id}")

        return code

    def delete_session(self, session_id: str, user_id: Optional[str] = None) -> bool:
        """Delete a session and its history. If user_id provided, verifies ownership."""
        conn = self._get_connection()
        cursor = conn.cursor()

        if user_id:
            cursor.execute("DELETE FROM sessions WHERE session_id = ? AND user_id = ?", (session_id, user_id))
        else:
            cursor.execute("DELETE FROM sessions WHERE session_id = ?", (session_id,))

        deleted = cursor.rowcount > 0
        cursor.execute("DELETE FROM session_history WHERE session_id = ?", (session_id,))

        conn.commit()

        print(f"[SessionStore] Deleted session {session_id} (deleted={deleted})")
        return deleted

    def list_sessions(
        self,
        limit: int = 50,
        offset: int = 0,
        user_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """List recent sessions, optionally filtered by user_id"""
        conn = self._get_connection()
        cursor = conn.cursor()

        if user_id:
            cursor.execute("""
                SELECT session_id, description, created_at, updated_at
                FROM sessions
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?
            """, (user_id, limit, offset))
        else:
            cursor.execute("""
                SELECT session_id, description, created_at, updated_at
                FROM sessions
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?
            """, (limit, offset))

        rows = cursor.fetchall()

        return [
            {
                "session_id": row["session_id"],
                "description": row["description"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"]
            }
            for row in rows
        ]

    def cleanup_old_sessions(self, days: int = 30) -> int:
        """Delete sessions older than N days"""
        conn = self._get_connection()
        cursor = conn.cursor()

        from datetime import timedelta
        cutoff = (datetime.now() - timedelta(days=days)).isoformat()

        cursor.execute("""
            DELETE FROM sessions
            WHERE created_at < ? AND updated_at IS NULL
        """, (cutoff,))

        count = cursor.rowcount
        conn.commit()

        print(f"[SessionStore] Cleaned up {count} old sessions")

        return count


# Global instance
_store = None


def get_session_store() -> SessionStore:
    """Get the global session store instance"""
    global _store
    if _store is None:
        # Store in project root
        db_path = Path(__file__).parent.parent.parent / "sessions.db"
        _store = SessionStore(str(db_path))
    return _store
