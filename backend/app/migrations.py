"""Versioned database changes.

Every change to the database's structure is a numbered migration below. On startup the server runs the
ones this database hasn't had yet, in order, and records each in `schema_migrations`, so each runs exactly
once per database (local SQLite, the Neon dev branch, production...).

Migration 0001 is the baseline: the tables as each service's `init_schema()` created them when versioned
migrations were introduced. Those `init_schema()` methods are now frozen; they only run on a database
that doesn't have the baseline yet (a new one, or one from before this file existed, where they safely
add whatever is missing).

To change the schema, add a migration at the end of MIGRATIONS:

    Migration("0002", "Reviews can be edited", lambda conn: conn.execute(
        "ALTER TABLE reviews ADD COLUMN edited_at TEXT")),

`up` gets a connection inside a transaction (shared with recording the migration, so a failure leaves
nothing half-done), and write SQL that works on both SQLite and PostgreSQL, using `ddl(conn, sql)` for
the `{id}`, `{blob}` and `{real}` types. Never edit or renumber a migration once it has been merged.
"""

import logging
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Callable, Iterable

import sqlite3

from app.db import DDL_TOKENS, utc_now

log = logging.getLogger("replayd.migrations")

# Any fixed number: Postgres advisory locks are identified by a 64-bit key.
_LOCK_KEY = 5_319_2026


def ddl(conn, sql: str) -> str:
    """Fill in `{id}`, `{blob}` and `{real}` with this database's column types."""
    return sql.format(**DDL_TOKENS["sqlite" if isinstance(conn, sqlite3.Connection) else "postgres"])


@dataclass(frozen=True)
class Migration:
    version: str
    description: str
    up: Callable[[Any], None] | None = None  # receives a connection inside a transaction
    baseline: bool = False  # 0001 only: create the tables through each service's init_schema()


MIGRATIONS: list[Migration] = [
    Migration("0001", "Baseline: every table as of the move to versioned migrations", baseline=True),
    Migration("0002", "Reviews can be edited: remember when", lambda conn: conn.execute(
        "ALTER TABLE reviews ADD COLUMN edited_at TEXT")),
    Migration("0003", "Blocking (owned by the Block service)", lambda conn: conn.execute(
        """CREATE TABLE blocks (
               blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               created_at TEXT NOT NULL,
               PRIMARY KEY (blocker_id, blocked_id)
           )""")),
    Migration("0004", "Sessions remember the device and when they were last used", lambda conn: (
        conn.execute("ALTER TABLE sessions ADD COLUMN device TEXT NOT NULL DEFAULT ''"),
        conn.execute("ALTER TABLE sessions ADD COLUMN last_seen_at TEXT"),
    )),
    Migration("0005", "Two-factor login: authenticator secrets (encrypted) and recovery codes", lambda conn: (
        conn.execute("ALTER TABLE users ADD COLUMN totp_secret TEXT"),
        conn.execute("ALTER TABLE users ADD COLUMN totp_pending TEXT"),
        conn.execute("ALTER TABLE users ADD COLUMN totp_enabled_at TEXT"),
        conn.execute("ALTER TABLE users ADD COLUMN totp_last_step INTEGER"),
        conn.execute(
            """CREATE TABLE recovery_codes (
                   user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                   code_hash TEXT NOT NULL,
                   used_at   TEXT,
                   PRIMARY KEY (user_id, code_hash)
               )"""
        ),
    )),
    Migration("0006", "Email addresses and email links (owned by the Email service)", lambda conn: (
        conn.execute(
            """CREATE TABLE user_emails (
                   user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                   email       TEXT NOT NULL,
                   verified_at TEXT,
                   updated_at  TEXT NOT NULL
               )"""
        ),
        conn.execute("CREATE UNIQUE INDEX idx_user_emails_email ON user_emails (lower(email))"),
        conn.execute(
            """CREATE TABLE email_tokens (
                   token_hash TEXT PRIMARY KEY,
                   user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                   purpose    TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
                   email      TEXT NOT NULL,
                   expires_at REAL NOT NULL,
                   used_at    TEXT
               )"""
        ),
    )),
    Migration("0007", "Remember when each account accepted the Terms", lambda conn: conn.execute(
        "ALTER TABLE users ADD COLUMN terms_accepted_at TEXT")),
    Migration("0008", "Likes on reviews (owned by the Review service)", lambda conn: (
        conn.execute(
            """CREATE TABLE review_likes (
                   review_id  INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
                   user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                   created_at TEXT NOT NULL,
                   PRIMARY KEY (review_id, user_id)
               )"""
        ),
        conn.execute("CREATE INDEX idx_review_likes_user ON review_likes (user_id)"),
    )),
    Migration("0009", "Notifications (owned by the Notification service)", lambda conn: (
        conn.execute(ddl(conn,
            """CREATE TABLE notifications (
                   id         {id},
                   user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                   kind       TEXT NOT NULL CHECK (kind IN ('follow', 'friend_request', 'friend_accept', 'like')),
                   actor_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                   review_id  INTEGER REFERENCES reviews(id) ON DELETE CASCADE,
                   created_at TEXT NOT NULL,
                   read_at    TEXT
               )""")),
        conn.execute("CREATE INDEX idx_notifications_user ON notifications (user_id, created_at)"),
    )),
    Migration("0010", "Listen-later list (owned by the Library service)", lambda conn: conn.execute(
        """CREATE TABLE listen_later (
               user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               item_id    TEXT NOT NULL REFERENCES catalog_items(item_id),
               created_at TEXT NOT NULL,
               PRIMARY KEY (user_id, item_id)
           )""")),
    Migration("0011", "Sessions know whether they belong to the mobile app", lambda conn: conn.execute(
        "ALTER TABLE sessions ADD COLUMN client TEXT NOT NULL DEFAULT 'web'")),
    Migration("0012", "Phones that get push notifications (owned by the Notification service)", lambda conn: conn.execute(
        """CREATE TABLE push_devices (
               token      TEXT PRIMARY KEY,
               user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               platform   TEXT NOT NULL,
               created_at TEXT NOT NULL
           )""")),
]


def _ensure_table(db) -> None:
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version     TEXT PRIMARY KEY,
            description TEXT NOT NULL,
            applied_at  TEXT NOT NULL
        );
        """
    )


@contextmanager
def _exclusive(db):
    """With Postgres, only one server instance migrates at a time: the others wait here, then find
    nothing left to do. (SQLite is a single local file, used by one server.)"""
    if getattr(db, "dialect", "") != "postgres":
        yield
        return
    with db.pool.connection() as conn:
        conn.autocommit = True
        conn.execute("SELECT pg_advisory_lock(%s)", (_LOCK_KEY,))
        try:
            yield
        finally:
            conn.execute("SELECT pg_advisory_unlock(%s)", (_LOCK_KEY,))


def applied(db) -> dict[str, str]:
    """Version -> when it was applied."""
    _ensure_table(db)
    with db.read() as conn:
        return {r["version"]: r["applied_at"] for r in conn.execute("SELECT version, applied_at FROM schema_migrations")}


def migrate(db, services: Iterable, migrations: list[Migration] = MIGRATIONS) -> list[str]:
    """Bring the database up to date. Returns the versions that ran."""
    _ensure_table(db)
    ran = []
    with _exclusive(db):
        done = applied(db)
        for migration in migrations:
            if migration.version in done:
                continue
            if migration.baseline:
                # Each init_schema() is idempotent and uses its own connections, so it runs first and
                # the version is recorded afterwards; if it's interrupted, it simply runs again.
                for service in services:
                    service.init_schema()
                with db.connect() as conn:
                    _record(conn, migration)
            else:
                with db.connect() as conn:
                    migration.up(conn)
                    _record(conn, migration)
            log.info("Applied migration %s: %s", migration.version, migration.description)
            ran.append(migration.version)
    return ran


def _record(conn, migration: Migration) -> None:
    conn.execute(
        "INSERT INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)",
        (migration.version, migration.description, utc_now()),
    )
