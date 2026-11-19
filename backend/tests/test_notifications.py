"""Notifications for follows, friend requests, accepted requests and likes."""

from tests.test_request_flow import ALBUM, client, register  # noqa: F401


def inbox(client, headers):
    return [(n["kind"], n["actor"]["username"]) for n in client.get("/api/notifications", headers=headers).json()]


def unread(client, headers):
    return client.get("/api/notifications/unread-count", headers=headers).json()["count"]


def test_follow_friend_and_like_notifications(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    review = client.post("/api/reviews", json={**ALBUM, "rating": 5, "body": "yes"}, headers=alice).json()

    client.post("/api/profiles/alice/follow", headers=bob)
    client.post("/api/friends/alice", headers=bob)
    client.post(f"/api/reviews/{review['id']}/like", headers=bob)
    assert inbox(client, alice) == [("like", "bob"), ("friend_request", "bob"), ("follow", "bob")]
    assert unread(client, alice) == 3
    like = client.get("/api/notifications", headers=alice).json()[0]
    assert like["review"] == {"id": review["id"], "item_id": ALBUM["item_id"], "title": "Blonde"}

    # Accepting replaces the request with an "accepted" note for Bob.
    client.post("/api/friends/bob/accept", headers=alice)
    assert ("friend_request", "bob") not in inbox(client, alice)
    assert inbox(client, bob) == [("friend_accept", "alice")]

    assert client.post("/api/notifications/read", headers=alice).status_code == 204
    assert unread(client, alice) == 0


def test_undoing_removes_the_notification(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    review = client.post("/api/reviews", json={**ALBUM, "rating": 5}, headers=alice).json()
    for _ in range(3):  # like, unlike, like again: one notification
        client.post(f"/api/reviews/{review['id']}/like", headers=bob)
        client.delete(f"/api/reviews/{review['id']}/like", headers=bob)
    client.post(f"/api/reviews/{review['id']}/like", headers=bob)
    client.post("/api/profiles/alice/follow", headers=bob)
    client.delete("/api/profiles/alice/follow", headers=bob)
    client.post("/api/friends/alice", headers=bob)
    client.delete("/api/friends/alice", headers=bob)  # cancelled request
    assert inbox(client, alice) == [("like", "bob")]


def test_no_notifications_across_a_block(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    client.post("/api/profiles/alice/follow", headers=bob)
    client.post("/api/blocks/bob", headers=alice)
    assert inbox(client, alice) == []  # the earlier one is hidden too
    assert unread(client, alice) == 0
