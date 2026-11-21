"""Settings for running on a public server (REPLAYD_ENV=production)."""

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app


@pytest.fixture
def production(monkeypatch):
    monkeypatch.setattr(config, "IS_PRODUCTION", True)
    monkeypatch.setattr(config, "SHOW_API_DOCS", False)


def test_production_needs_a_real_secret(production, monkeypatch):
    monkeypatch.delenv("REPLAYD_SECRET", raising=False)
    with pytest.raises(config.ConfigError):
        config.load_secret()
    monkeypatch.setenv("REPLAYD_SECRET", "short")
    with pytest.raises(config.ConfigError):
        config.load_secret()
    monkeypatch.setenv("REPLAYD_SECRET", "x" * 64)
    assert config.load_secret() == "x" * 64


def test_production_needs_postgres_and_a_public_url(production, monkeypatch):
    monkeypatch.setattr(config, "PUBLIC_URL", "https://replayd.example")
    with pytest.raises(config.ConfigError):
        config.check_production("")
    config.check_production("postgresql://user@host/db")
    monkeypatch.setattr(config, "PUBLIC_URL", "")
    with pytest.raises(config.ConfigError):
        config.check_production("postgresql://user@host/db")


def test_production_hides_api_docs_and_uses_https_only_cookies(production, tmp_path):
    app = create_app(db_path=tmp_path / "t.db", secret="s" * 40, preload_charts=False)
    with TestClient(app) as client:
        # /docs then falls through to the web app's own page (if it's built), not the API docs.
        assert "swagger" not in client.get("/docs").text.lower()
        assert "openapi" not in client.get("/openapi.json").text.lower()
        response = client.post("/api/auth/register", json={"accept_terms": True, "username": "alice", "password": "secret123"})
        assert "secure" in response.headers["set-cookie"].lower()


def test_development_keeps_api_docs(tmp_path):
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)
    with TestClient(app) as client:
        assert "swagger" in client.get("/docs").text.lower()
