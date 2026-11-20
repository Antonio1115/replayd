"""The listen-later list."""

from tests.test_request_flow import ALBUM, client, register  # noqa: F401


def test_save_list_and_remove(client):
    alice, bob = register(client, "alice"), register(client, "bob")
    assert client.post("/api/library/listen-later", json=ALBUM, headers=alice).status_code == 201
    client.post("/api/library/listen-later", json=ALBUM, headers=alice)  # saving twice keeps one
    saved = client.get("/api/library/listen-later", headers=alice).json()
    assert [i["title"] for i in saved] == ["Blonde"] and saved[0]["saved_at"]
    assert client.get(f"/api/library/listen-later/{ALBUM['item_id']}", headers=alice).json() == {"saved": True}
    assert client.get("/api/library/listen-later", headers=bob).json() == []  # private to you
    assert client.get("/api/library/listen-later").status_code == 401

    client.delete(f"/api/library/listen-later/{ALBUM['item_id']}", headers=alice)
    assert client.get("/api/library/listen-later", headers=alice).json() == []


def test_reviewing_takes_it_off_the_list(client):
    alice = register(client, "alice")
    client.post("/api/library/listen-later", json=ALBUM, headers=alice)
    client.post("/api/reviews", json={**ALBUM, "rating": 4}, headers=alice)
    assert client.get("/api/library/listen-later", headers=alice).json() == []
