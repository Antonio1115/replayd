"""Two-factor login with an authenticator app, and recovery codes."""

import time

from app import totp
from tests.test_request_flow import client, register  # noqa: F401


def test_totp_matches_the_rfc_test_vector():
    # RFC 6238 appendix B, SHA-1: secret "12345678901234567890", T = 59 -> 94287082 (8 digits; we use the last 6).
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    assert totp.code_at(secret, 59 // 30) == "287082"
    assert totp.verify(secret, "287 082", now=59) == 1
    assert totp.verify(secret, "287082", last_used_step=1, now=59) is None  # can't be replayed
    assert totp.verify(secret, "000000", now=59) is None


def enable(client, headers):
    setup = client.post("/api/auth/2fa/setup", headers=headers).json()
    assert setup["otpauth_uri"].startswith("otpauth://totp/Replayd:alice?secret=")
    code = totp.code_at(setup["secret"], totp.current_step())
    codes = client.post("/api/auth/2fa/enable", json={"code": code}, headers=headers).json()["recovery_codes"]
    return setup["secret"], codes


def password_step(client):
    response = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"})
    client.cookies.clear()
    return response.json()


def test_login_needs_a_code_once_enabled(client):
    alice = register(client, "alice")
    secret, codes = enable(client, alice)
    assert len(codes) == 10
    assert client.get("/api/auth/2fa", headers=alice).json()["recovery_codes_left"] == 10

    first = password_step(client)
    assert first["two_factor_required"] is True and "token" not in first and "user" not in first
    wrong = client.post("/api/auth/login/2fa", json={"challenge": first["challenge"], "code": "000000"})
    assert wrong.status_code == 401

    # The code from enabling was already used, so wait for a fresh step's code in the test instead.
    code = totp.code_at(secret, totp.current_step() + 1)
    done = client.post("/api/auth/login/2fa", json={"challenge": first["challenge"], "code": code})
    assert done.status_code == 200 and done.json()["user"]["username"] == "alice"
    client.cookies.clear()
    # The same code can't log in twice.
    again = client.post("/api/auth/login/2fa", json={"challenge": password_step(client)["challenge"], "code": code})
    assert again.status_code == 401


def test_recovery_codes_work_once(client):
    alice = register(client, "alice")
    _, codes = enable(client, alice)
    challenge = password_step(client)["challenge"]
    assert client.post("/api/auth/login/2fa", json={"challenge": challenge, "code": codes[0].upper()}).status_code == 200
    client.cookies.clear()
    challenge = password_step(client)["challenge"]
    assert client.post("/api/auth/login/2fa", json={"challenge": challenge, "code": codes[0]}).status_code == 401
    assert client.get("/api/auth/2fa", headers=alice).json()["recovery_codes_left"] == 9


def test_secret_is_encrypted_at_rest(client):
    alice = register(client, "alice")
    secret, _ = enable(client, alice)
    with client.app.state.db.read() as conn:
        stored = conn.execute("SELECT totp_secret FROM users WHERE username = 'alice'").fetchone()["totp_secret"]
    assert secret not in stored and len(stored) > 50


def test_disable_needs_password_and_code(client):
    alice = register(client, "alice")
    secret, codes = enable(client, alice)
    assert client.post("/api/auth/2fa/disable", json={"password": "wrong", "code": codes[1]}, headers=alice).status_code == 403
    assert client.post("/api/auth/2fa/disable", json={"password": "secret123", "code": codes[1]}, headers=alice).status_code == 204
    assert "token" in password_step(client)  # back to one step


def test_wrong_codes_are_rate_limited(client):
    register(client, "alice")
    alice = {"Authorization": "Bearer " + client.post(
        "/api/auth/login", json={"username": "alice", "password": "secret123"}).json()["token"]}
    client.cookies.clear()
    enable(client, alice)
    challenge = password_step(client)["challenge"]
    statuses = [client.post("/api/auth/login/2fa", json={"challenge": challenge, "code": "000000"}).status_code for _ in range(6)]
    assert statuses[:5] == [401] * 5 and statuses[5] == 429


def test_expired_or_forged_challenge(client):
    register(client, "alice")
    assert client.post("/api/auth/login/2fa", json={"challenge": "made.up", "code": "123456"}).status_code == 401
