"""Logins from the mobile app: long-lived, token-only, labelled with the device."""

import time

from app import security
from tests.test_request_flow import client  # noqa: F401

APP = {"X-Replayd-Client": "app", "X-Replayd-Device": "iPhone 15 - iOS 18"}


def test_app_login_is_long_lived_and_has_no_cookie(client):
    signup = client.post("/api/auth/register", json={"username": "alice", "password": "secret123", "accept_terms": True},
                         headers=APP)
    assert signup.status_code == 201 and "set-cookie" not in signup.headers
    token = {"Authorization": f"Bearer {signup.json()['token']}"}
    sessions = client.get("/api/auth/sessions", headers=token).json()
    assert sessions[0]["device"] == "iPhone 15 - iOS 18"
    with client.app.state.db.read() as conn:
        row = conn.execute("SELECT client, expires_at FROM sessions").fetchone()
    assert row["client"] == "app" and row["expires_at"] > time.time() + 50 * 24 * 3600
    claims = security.TokenSigner("test-secret").read_claims(signup.json()["token"])
    assert claims["exp"] > time.time() + 300 * 24 * 3600


def test_web_login_unchanged(client):
    web = client.post("/api/auth/register", json={"username": "bob", "password": "secret123", "accept_terms": True})
    assert "httponly" in web.headers["set-cookie"].lower()
    with client.app.state.db.read() as conn:
        row = conn.execute("SELECT client, expires_at FROM sessions").fetchone()
    assert row["client"] == "web" and row["expires_at"] < time.time() + 8 * 24 * 3600
