"""Signing up needs the age and Terms checkbox."""

from tests.test_request_flow import client  # noqa: F401


def test_signup_needs_terms(client):
    refused = client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    assert refused.status_code == 422 and "Terms" in refused.json()["detail"]
    ok = client.post("/api/auth/register", json={"username": "alice", "password": "secret123", "accept_terms": True})
    assert ok.status_code == 201
    with client.app.state.db.read() as conn:
        assert conn.execute("SELECT terms_accepted_at FROM users WHERE username = 'alice'").fetchone()["terms_accepted_at"]
