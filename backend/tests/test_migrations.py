"""Versioned migrations: each runs once per database, in order."""

from app import manage, migrations
from app import db as db_module  # looked up at call time, so the Postgres test mode applies
from app.main import create_app
from app.migrations import Migration, migrate
from app.services.base import Service


def test_new_database_gets_the_baseline(tmp_path):
    create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)
    db = db_module.open_database(tmp_path / "t.db")
    assert list(migrations.applied(db)) == [m.version for m in migrations.MIGRATIONS]


def test_baseline_only_runs_once(tmp_path, monkeypatch):
    create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)

    def fail(self):
        raise AssertionError("init_schema ran again")

    # Second startup: the baseline is recorded, so no service's init_schema runs.
    for cls in Service.__subclasses__():
        monkeypatch.setattr(cls, "init_schema", fail)
    create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)


def test_new_migrations_run_once_in_order(tmp_path):
    db = db_module.open_database(tmp_path / "t.db")
    calls = []
    steps = [
        Migration("0001", "baseline", baseline=True),
        Migration("0002", "add a table", lambda conn: (calls.append("0002"), conn.execute(
            "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)"))),
        Migration("0003", "add a column", lambda conn: (calls.append("0003"), conn.execute(
            "ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0"))),
    ]
    assert migrate(db, [], steps) == ["0001", "0002", "0003"]
    assert migrate(db, [], steps) == []  # nothing left to do
    assert calls == ["0002", "0003"]
    with db.connect() as conn:
        conn.execute("INSERT INTO notes (id, body, pinned) VALUES (1, 'hi', 1)")


def test_a_failed_migration_leaves_nothing_behind(tmp_path):
    db = db_module.open_database(tmp_path / "t.db")

    def broken(conn):
        conn.execute("CREATE TABLE half (id INTEGER)")
        raise RuntimeError("oops")

    steps = [Migration("0001", "baseline", baseline=True), Migration("0002", "broken", broken)]
    try:
        migrate(db, [], steps)
    except RuntimeError:
        pass
    assert list(migrations.applied(db)) == ["0001"]
    # The table it created was rolled back with it.
    try:
        with db.read() as conn:
            conn.execute("SELECT 1 FROM half")
        exists = True
    except Exception:
        exists = False
    assert not exists


def test_manage_lists_migrations(tmp_path, monkeypatch, capsys):
    from app import config

    create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)
    monkeypatch.setattr(config, "DB_PATH", tmp_path / "t.db")
    assert manage.main(["migrations"]) == 0
    assert capsys.readouterr().out.startswith("0001  applied")
