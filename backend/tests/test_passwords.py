"""Breached passwords are refused; changing your password ends other sessions."""

import hashlib

import httpx
from fastapi.testclient import TestClient

from app.main import create_app
from app.passwords import BreachChecker
from tests.test_request_flow import client, register  # noqa: F401

LEAKED = "password123"


def fake_pwned(seen: list):
    digest = hashlib.sha1(LEAKED.encode()).hexdigest().upper()

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        body = f"0000000000000000000000000000000000A:0\r\n{digest[5:]}:2389787\r\n" if digest.startswith(request.url.path[-5:]) else "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:3"
        return httpx.Response(200, text=body)

    return httpx.MockTransport(handler)


def test_only_a_hash_prefix_is_sent():
    seen = []
    checker = BreachChecker(transport=fake_pwned(seen))
    assert checker.times_leaked(LEAKED) == 2389787
    assert checker.times_leaked("a perfectly unique passphrase 77") == 0
    assert all(len(path.rsplit("/", 1)[1]) == 5 for path in seen)  # 5 hex characters, never the password


def test_service_down_doesnt_block_signups():
    def down(request):
        raise httpx.ConnectError("no network")

    assert BreachChecker(transport=httpx.MockTransport(down)).times_leaked(LEAKED) == 0


def test_signup_refuses_breached_passwords(tmp_path):
    checker = BreachChecker(transport=fake_pwned([]))
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False, breaches=checker)
    with TestClient(app) as c:
        refused = c.post("/api/auth/register", json={"accept_terms": True, "username": "alice", "password": LEAKED})
        assert refused.status_code == 422 and "data breach" in refused.json()["detail"]
        assert c.post("/api/auth/register", json={"accept_terms": True, "username": "alice", "password": "unique-pass-4821"}).status_code == 201


def test_change_password_ends_other_sessions(client):
    phone = register(client, "alice")
    laptop = {"Authorization": "Bearer " + client.post(
        "/api/auth/login", json={"username": "alice", "password": "secret123"}).json()["token"]}
    client.cookies.clear()

    wrong = client.put("/api/auth/password", json={"current_password": "nope", "new_password": "new-pass-123"}, headers=laptop)
    assert wrong.status_code == 403
    changed = client.put("/api/auth/password", json={"current_password": "secret123", "new_password": "new-pass-123"}, headers=laptop)
    assert changed.status_code == 200
    client.cookies.clear()
    new_laptop = {"Authorization": "Bearer " + changed.json()["token"]}

    assert client.get("/api/auth/me", headers=phone).status_code == 401  # the other device is logged out
    assert client.get("/api/auth/me", headers=laptop).status_code == 401
    assert client.get("/api/auth/me", headers=new_laptop).status_code == 200  # this one got a new session
    assert client.post("/api/auth/login", json={"username": "alice", "password": "new-pass-123"}).status_code == 200
