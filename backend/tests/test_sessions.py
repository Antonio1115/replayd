"""The list of devices you're logged in on, and logging one of them out."""

from app.security import describe_device
from tests.test_request_flow import client, register  # noqa: F401

CHROME_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"


def test_device_labels():
    assert describe_device(CHROME_WINDOWS) == "Chrome on Windows"
    assert describe_device(SAFARI_IPHONE) == "Safari on iPhone"
    assert describe_device("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0") == "Firefox on Linux"
    assert describe_device(None) == "Unknown device"


def login(client, user_agent):
    response = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"},
                           headers={"User-Agent": user_agent})
    client.cookies.clear()
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_list_and_end_sessions(client):
    register(client, "alice")
    laptop = login(client, CHROME_WINDOWS)
    phone = login(client, SAFARI_IPHONE)

    listed = client.get("/api/auth/sessions", headers=laptop).json()
    devices = {s["device"]: s for s in listed}
    assert {"Chrome on Windows", "Safari on iPhone"} <= set(devices)
    assert devices["Chrome on Windows"]["current"] is True and devices["Safari on iPhone"]["current"] is False
    assert all(len(s["id"]) == 16 for s in listed)

    # Log the phone out from the laptop.
    assert client.delete(f"/api/auth/sessions/{devices['Safari on iPhone']['id']}", headers=laptop).status_code == 204
    assert client.get("/api/auth/me", headers=phone).status_code == 401
    assert client.get("/api/auth/me", headers=laptop).status_code == 200


def test_cant_end_someone_elses_session(client):
    register(client, "alice")
    bob = register(client, "bob")
    alices = login(client, CHROME_WINDOWS)
    target = client.get("/api/auth/sessions", headers=alices).json()[0]["id"]
    assert client.delete(f"/api/auth/sessions/{target}", headers=bob).status_code == 404
    assert client.get("/api/auth/me", headers=alices).status_code == 200
    assert client.delete("/api/auth/sessions/not-an-id", headers=bob).status_code == 404
