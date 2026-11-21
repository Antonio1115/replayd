"""Email verification and password reset."""

import re

import pytest
from fastapi.testclient import TestClient

from app.email import ConsoleMailer
from app.main import create_app
from tests.test_request_flow import register


@pytest.fixture
def mail(tmp_path):
    mailer = ConsoleMailer()
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False, mailer=mailer)
    with TestClient(app) as client:
        yield client, mailer


def link_token(mailer) -> str:
    return re.search(r"token=([\w-]+)", mailer.sent[-1].text).group(1)


def add_email(client, headers, email="alice@example.com"):
    return client.put("/api/account/email", json={"email": email, "password": "secret123"}, headers=headers)


def test_add_and_verify_email(mail):
    client, mailer = mail
    alice = register(client, "alice")
    assert add_email(client, alice, "not-an-email").status_code == 422
    assert client.put("/api/account/email", json={"email": "a@b.co", "password": "wrong"}, headers=alice).status_code == 403

    added = add_email(client, alice).json()
    assert added == {"email": "alice@example.com", "verified": False, "delivers": False}
    assert mailer.sent[-1].to == "alice@example.com" and "/verify-email#token=" in mailer.sent[-1].text

    token = link_token(mailer)
    assert client.post("/api/auth/email/verify", json={"token": token}).json()["verified"] is True
    assert client.get("/api/account/email", headers=alice).json()["verified"] is True
    assert client.post("/api/auth/email/verify", json={"token": token}).status_code == 400  # once only


def test_email_belongs_to_one_account(mail):
    client, _ = mail
    alice, bob = register(client, "alice"), register(client, "bob")
    add_email(client, alice)
    clash = client.put("/api/account/email", json={"email": "ALICE@example.com", "password": "secret123"}, headers=bob)
    assert clash.status_code == 409


def test_password_reset(mail):
    client, mailer = mail
    alice = register(client, "alice")
    add_email(client, alice)
    client.post("/api/auth/email/verify", json={"token": link_token(mailer)})
    sent_before = len(mailer.sent)

    # Unknown addresses get the same answer, and no email.
    assert client.post("/api/auth/password/forgot", json={"email": "nobody@example.com"}).status_code == 202
    assert len(mailer.sent) == sent_before
    assert client.post("/api/auth/password/forgot", json={"email": "Alice@Example.com"}).status_code == 202
    assert "/reset-password#token=" in mailer.sent[-1].text
    token = link_token(mailer)

    assert client.post("/api/auth/password/reset", json={"token": token, "new_password": "brand-new-pass"}).status_code == 204
    assert client.get("/api/auth/me", headers=alice).status_code == 401  # every session ended
    assert client.post("/api/auth/login", json={"username": "alice", "password": "brand-new-pass"}).status_code == 200
    assert client.post("/api/auth/password/reset", json={"token": token, "new_password": "another-pass-1"}).status_code == 400


def test_unverified_email_cant_reset(mail):
    client, mailer = mail
    alice = register(client, "alice")
    add_email(client, alice)
    sent = len(mailer.sent)
    client.post("/api/auth/password/forgot", json={"email": "alice@example.com"})
    assert len(mailer.sent) == sent


def test_changed_email_invalidates_old_link(mail):
    client, mailer = mail
    alice = register(client, "alice")
    add_email(client, alice, "old@example.com")
    old = link_token(mailer)
    add_email(client, alice, "new@example.com")
    assert client.post("/api/auth/email/verify", json={"token": old}).status_code == 400
    assert client.post("/api/auth/email/verify", json={"token": link_token(mailer)}).status_code == 200
