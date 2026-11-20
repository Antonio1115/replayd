"""Liking reviews, and sorting an album's reviews by popularity."""

from tests.test_request_flow import ALBUM, client, register  # noqa: F401


def review(client, headers, body):
    return client.post("/api/reviews", json={**ALBUM, "rating": 4, "body": body}, headers=headers).json()


def test_like_and_unlike(client):
    alice, bob, cara = register(client, "alice"), register(client, "bob"), register(client, "cara")
    mine = review(client, alice, "great")

    assert client.post(f"/api/reviews/{mine['id']}/like", headers=bob).json() == {"liked_by_me": True, "like_count": 1}
    client.post(f"/api/reviews/{mine['id']}/like", headers=bob)  # liking twice counts once
    client.post(f"/api/reviews/{mine['id']}/like", headers=cara)

    as_bob = client.get(f"/api/reviews/item/{ALBUM['item_id']}", headers=bob).json()[0]
    assert as_bob["like_count"] == 2 and as_bob["liked_by_me"] is True
    assert client.get("/api/reviews/recent").json()[0]["liked_by_me"] is False  # logged out

    assert client.delete(f"/api/reviews/{mine['id']}/like", headers=bob).json() == {"liked_by_me": False, "like_count": 1}
    assert client.post(f"/api/reviews/{mine['id']}/like", headers=alice).status_code == 400  # not your own
    assert client.post("/api/reviews/999/like", headers=bob).status_code == 404


def test_popular_sort(client):
    alice, bob, cara, dan = (register(client, n) for n in ("alice", "bob", "cara", "dan"))
    first = review(client, alice, "first")
    second = review(client, bob, "second")
    for who in (cara, dan):
        client.post(f"/api/reviews/{first['id']}/like", headers=who)
    recent = [r["body"] for r in client.get(f"/api/reviews/item/{ALBUM['item_id']}").json()]
    popular = [r["body"] for r in client.get(f"/api/reviews/item/{ALBUM['item_id']}?sort=popular").json()]
    assert recent == ["second", "first"] and popular == ["first", "second"]
    assert second["like_count"] == 0


def test_cant_like_what_you_cant_see(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    mine = review(client, alice, "hi")
    client.post("/api/blocks/bob", headers=alice)
    assert client.post(f"/api/reviews/{mine['id']}/like", headers=bob).status_code == 404
