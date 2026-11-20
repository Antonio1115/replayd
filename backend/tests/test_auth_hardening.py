"""Login doesn't reveal which usernames exist, and admins from settings follow the sign-up rules."""

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app
from app.services import auth_service
from tests.test_request_flow import client, register  # noqa: F401


def test_unknown_username_still_checks_a_password(client, monkeypatch):
    register(client, "alice")
    checked = []
    original = auth_service.verify_password
    monkeypatch.setattr(auth_service, "verify_password", lambda pw, stored: checked.append(stored) or original(pw, stored))

    for username in ("alice", "nobody_here"):
        response = client.post("/api/auth/login", json={"username": username, "password": "wrong-password"})
        assert response.status_code == 401 and response.json()["detail"] == "Invalid username or password"
    # Both attempts did the (slow) password check, so they take about as long.
    assert len(checked) == 2 and all(s.startswith("pbkdf2_sha256$") for s in checked)


@pytest.mark.parametrize("admin", [("bad name!", "long-enough-pw"), ("good_name", "short"), ("good_name", "GOOD_NAME")])
def test_admin_from_settings_must_follow_signup_rules(tmp_path, admin):
    with pytest.raises(config.ConfigError):
        create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False, admin=admin)


def test_existing_account_can_still_be_made_admin_from_settings(tmp_path):
    first = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False)
    with TestClient(first) as c:
        register(c, "pierre")
    # Promoting an account that already exists doesn't need its password, so it isn't checked.
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False, admin=("pierre", "x"))
    with TestClient(app) as c:
        me = c.post("/api/auth/login", json={"username": "pierre", "password": "secret123"}).json()
        assert me["user"]["is_admin"] is True
