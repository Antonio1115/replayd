"""Findings from the security review, kept as tests so they stay fixed."""

import re

import pytest
from fastapi.testclient import TestClient

from app import config
from app.email import ConsoleMailer
from app.main import create_app
from tests.test_request_flow import client, register  # noqa: F401


@pytest.fixture
def mail(tmp_path):
    mailer = ConsoleMailer()
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False, mailer=mailer)
    with TestClient(app) as c:
        yield c, mailer


def test_reset_links_ignore_the_host_header(mail, monkeypatch):
    client, mailer = mail
    monkeypatch.setattr(config, "PUBLIC_URL", "https://replayd.example")
    alice = register(client, "alice")
    client.put("/api/account/email", json={"email": "a@example.com", "password": "secret123"},
               headers={**alice, "Host": "evil.example"})
    assert "https://replayd.example/verify-email#token=" in mailer.sent[-1].text
    assert "evil.example" not in mailer.sent[-1].text


def test_production_never_uses_the_host_header(monkeypatch):
    monkeypatch.setattr(config, "IS_PRODUCTION", True)
    monkeypatch.setattr(config, "PUBLIC_URL", "")

    class Request:
        base_url = "http://evil.example/"

    with pytest.raises(config.ConfigError):
        config.site_url(Request())


def test_link_tokens_stay_out_of_server_logs(mail):
    client, mailer = mail
    alice = register(client, "alice")
    client.put("/api/account/email", json={"email": "a@example.com", "password": "secret123"}, headers=alice)
    # The token is after "#", which browsers don't send to the server.
    assert re.search(r"/verify-email#token=[\w-]+", mailer.sent[-1].text)


def test_production_mailer_redacts_tokens(caplog):
    mailer = ConsoleMailer(redact=True)
    from app.email import Email

    mailer.send(Email(to="a@example.com", subject="Reset", text="https://x/reset-password#token=abc123XYZ"))
    assert "abc123XYZ" not in caplog.text and "token=[hidden]" in caplog.text


def test_session_check_is_quiet_for_visitors(client):
    assert client.get("/api/auth/session").json() == {"user": None}
    alice = register(client, "alice")
    assert client.get("/api/auth/session", headers=alice).json()["user"]["username"] == "alice"
