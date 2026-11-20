"""Blocking hides two people from each other and ends follows and friendships between them."""

from tests.test_admin import admin
from tests.test_request_flow import ALBUM, client, register  # noqa: F401


def setup(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    client.post("/api/profiles/bob/follow", headers=alice)
    client.post("/api/profiles/alice/follow", headers=bob)
    client.post("/api/friends/bob", headers=alice)
    client.post("/api/friends/alice/accept", headers=bob)
    client.post("/api/reviews", json={**ALBUM, "rating": 4, "body": "bob's take"}, headers=bob)
    return alice, bob


def test_blocking_hides_both_people_from_each_other(client):
    alice, bob = setup(client)
    assert client.post("/api/blocks/bob", headers=alice).status_code == 204

    # Alice sees that she blocked Bob, without his content; Bob can't see Alice at all.
    seen = client.get("/api/profiles/bob", headers=alice).json()
    assert seen["blocked"] is True and seen["can_view"] is False and seen["favorite_albums"] == []
    assert client.get("/api/profiles/alice", headers=bob).status_code == 404
    # Bob's reviews disappear for Alice everywhere, and they don't find each other in search.
    assert client.get("/api/reviews/recent", headers=alice).json() == []
    assert client.get(f"/api/reviews/item/{ALBUM['item_id']}", headers=alice).json() == []
    assert client.get("/api/profiles", params={"q": "bob"}, headers=alice).json() == []
    assert client.get("/api/profiles", params={"q": "ali"}, headers=bob).json() == []
    # Everyone else still sees Bob's review, and it still counts toward the rating.
    assert len(client.get("/api/reviews/recent").json()) == 1
    # Follows and the friendship are gone, and neither can start them again.
    assert client.get("/api/feed", headers=alice).json() == []
    assert client.get("/api/friends", headers=alice).json() == []
    for who, other in ((alice, "bob"), (bob, "alice")):
        assert client.post(f"/api/profiles/{other}/follow", headers=who).status_code == 403
        assert client.post(f"/api/friends/{other}", headers=who).status_code == 403

    assert [b["username"] for b in client.get("/api/blocks", headers=alice).json()] == ["bob"]


def test_unblocking_lets_them_reconnect(client):
    alice, bob = setup(client)
    client.post("/api/blocks/bob", headers=alice)
    assert client.delete("/api/blocks/bob", headers=alice).status_code == 204
    assert client.get("/api/profiles/alice", headers=bob).status_code == 200
    assert client.post("/api/profiles/alice/follow", headers=bob).status_code == 200
    assert len(client.get("/api/reviews/recent", headers=alice).json()) == 1
    # The old friendship isn't restored; they can send a new request.
    assert client.post("/api/friends/alice", headers=bob).json()["status"] == "outgoing"


def test_cant_block_yourself_and_admins_still_see_blocked_profiles(client):
    alice, bob = setup(client)
    assert client.post("/api/blocks/alice", headers=alice).status_code == 400
    client.post("/api/blocks/replayd_admin", headers=alice)
    # Moderation keeps working: a blocked admin can still look at the account.
    assert client.get("/api/profiles/alice", headers=admin(client)).status_code == 200
