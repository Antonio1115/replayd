"""Push notifications: devices register, notifications become pushes, dead tokens are dropped."""

import json
import time

import httpx
from fastapi.testclient import TestClient

from app.main import create_app
from app.push import EXPO_PUSH_URL, PushSender
from tests.test_request_flow import ALBUM, register

TOKEN = "ExponentPushToken[abcdefghijklmnop]"


def fake_expo(sent: list, dead: set = frozenset()):
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == EXPO_PUSH_URL
        batch = json.loads(request.content)
        sent.extend(batch)
        tickets = [{"status": "error", "details": {"error": "DeviceNotRegistered"}} if m["to"] in dead else {"status": "ok"} for m in batch]
        return httpx.Response(200, json={"data": tickets})
    return httpx.MockTransport(handler)


def make(tmp_path, sent, dead=frozenset()):
    app = create_app(db_path=tmp_path / "t.db", secret="s", preload_charts=False,
                     push=PushSender(transport=fake_expo(sent, dead)))
    app.state.notifications.push_interval = 0.05  # the background sender, sped up for tests
    return app, app.state.notifications


def settle(notifications, seconds=3.0):
    """Wait for the background sender to empty the outbox."""
    deadline = time.time() + seconds
    while notifications.outbox and time.time() < deadline:
        time.sleep(0.05)
    time.sleep(0.3)


def test_likes_and_follows_become_pushes(tmp_path):
    sent = []
    app, notifications = make(tmp_path, sent)
    with TestClient(app) as client:
        alice, bob = register(client, "alice"), register(client, "bob")
        assert client.post("/api/notifications/devices", json={"token": TOKEN, "platform": "ios"}, headers=alice).status_code == 204
        review = client.post("/api/reviews", json={**ALBUM, "rating": 5}, headers=alice).json()
        client.post(f"/api/reviews/{review['id']}/like", headers=bob)
        client.post("/api/profiles/alice/follow", headers=bob)
        settle(notifications)
    bodies = sorted(m["body"] for m in sent)
    assert bodies == ["bob liked your review of Blonde", "bob started following you"]
    like = next(m for m in sent if "liked" in m["body"])
    assert like["to"] == TOKEN and like["data"]["url"] == f"/item/{ALBUM['item_id']}"


def test_undone_actions_send_nothing(tmp_path):
    sent = []
    app, notifications = make(tmp_path, sent)
    notifications.push_interval = 2.0  # the real delay: an undo within it means no push at all
    with TestClient(app) as client:
        alice, bob = register(client, "alice"), register(client, "bob")
        client.post("/api/notifications/devices", json={"token": TOKEN}, headers=alice)
        client.post("/api/profiles/alice/follow", headers=bob)
        client.delete("/api/profiles/alice/follow", headers=bob)  # unfollowed before the push went out
        settle(notifications)
    assert sent == []


def test_dead_tokens_are_forgotten_and_logout_removes_the_phone(tmp_path):
    sent = []
    app, notifications = make(tmp_path, sent, dead={TOKEN})
    with TestClient(app) as client:
        alice, bob = register(client, "alice"), register(client, "bob")
        client.post("/api/notifications/devices", json={"token": TOKEN}, headers=alice)
        client.post("/api/profiles/alice/follow", headers=bob)
        settle(notifications)
        with app.state.db.read() as conn:
            assert conn.execute("SELECT COUNT(*) AS n FROM push_devices").fetchone()["n"] == 0

        other = "ExpoPushToken[zyxwvutsrqponmlk]"
        client.post("/api/notifications/devices", json={"token": other}, headers=alice)
        assert client.post("/api/notifications/devices/remove", json={"token": other}, headers=alice).status_code == 204
        with app.state.db.read() as conn:
            assert conn.execute("SELECT COUNT(*) AS n FROM push_devices").fetchone()["n"] == 0
        assert client.post("/api/notifications/devices", json={"token": "not-a-token-at-all"}, headers=alice).status_code == 422
