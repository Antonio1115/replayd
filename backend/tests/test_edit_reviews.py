"""Editing and deleting your own reviews keeps album averages right."""

from tests.test_admin import admin
from tests.test_request_flow import ALBUM, client, register  # noqa: F401


def review(client, headers, rating, body="ok"):
    response = client.post("/api/reviews", json={**ALBUM, "rating": rating, "body": body}, headers=headers)
    assert response.status_code == 201
    return response.json()


def item(client):
    return client.get(f"/api/catalog/items/{ALBUM['item_id']}").json()


def test_edit_your_review(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    mine = review(client, alice, 2, "meh")
    review(client, bob, 4)
    assert mine["edited_at"] is None

    edited = client.put(f"/api/reviews/{mine['id']}", json={"rating": 5, "body": "  grew on me  "}, headers=alice)
    assert edited.status_code == 200
    body = edited.json()
    assert (body["rating"], body["body"]) == (5, "grew on me") and body["edited_at"]
    assert item(client)["avg_rating"] == 4.5 and item(client)["review_count"] == 2


def test_delete_your_review(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    mine = review(client, alice, 1)
    review(client, bob, 5)
    client.post("/api/reports", json={"target_type": "review", "review_id": mine["id"], "reason": "spam"}, headers=bob)

    assert client.delete(f"/api/reviews/{mine['id']}", headers=alice).status_code == 204
    assert item(client)["avg_rating"] == 5.0 and item(client)["review_count"] == 1
    assert [r["username"] for r in client.get("/api/reviews/recent").json()] == ["bob"]
    assert client.get("/api/moderation/reports", headers=admin(client)).json() == []  # nothing left to review
    assert client.delete(f"/api/reviews/{mine['id']}", headers=alice).status_code == 404


def test_only_the_author_can_change_a_review(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    mine = review(client, alice, 3)
    assert client.put(f"/api/reviews/{mine['id']}", json={"rating": 1}, headers=bob).status_code == 403
    assert client.delete(f"/api/reviews/{mine['id']}", headers=bob).status_code == 403
    assert client.put(f"/api/reviews/{mine['id']}", json={"rating": 1}).status_code == 401
    assert client.put(f"/api/reviews/{mine['id']}", json={"rating": 9}, headers=alice).status_code == 422


def test_editing_a_hidden_review_keeps_it_out_of_the_average(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    mine = review(client, alice, 1)
    review(client, bob, 5)
    client.post(f"/api/moderation/reviews/{mine['id']}/hide", json={}, headers=admin(client))
    client.put(f"/api/reviews/{mine['id']}", json={"rating": 2}, headers=alice)
    assert item(client)["avg_rating"] == 5.0 and item(client)["review_count"] == 1
