import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.db import utc_now
from app.security import CurrentUser
from app.services.base import Service
from app.services.catalog_service import ITEM_COLUMNS, CatalogService


class SavedItem(BaseModel):
    item_id: str = Field(min_length=1, max_length=64)
    item_type: Literal["album", "song"]
    title: str = Field(min_length=1, max_length=300)
    artist: str = Field(min_length=1, max_length=300)
    artwork_url: str | None = Field(default=None, max_length=500)
    release_date: str | None = Field(default=None, max_length=40)


class LibraryService(Service):
    """Your listen-later list: albums and songs you want to get to. Private to you.

    Owns `listen_later` (migration 0010). Saving calls the Catalog service to make sure the item exists.
    The Review service calls `remove` when you review something, so it drops off the list once heard.
    """

    name = "library"

    def __init__(self, *args, catalog: CatalogService, **kwargs):
        super().__init__(*args, **kwargs)
        self.catalog = catalog

    # ---- called directly by the Review service, inside its transaction ------------------

    @staticmethod
    def remove(conn: sqlite3.Connection, user_id: int, item_id: str) -> None:
        conn.execute("DELETE FROM listen_later WHERE user_id = ? AND item_id = ?", (user_id, item_id))

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/library", tags=["library"])
        save_limit = self.auth.limited(200, 3600, "You've saved a lot of music. Try again later.")
        columns = ", ".join("c." + c.strip() for c in ITEM_COLUMNS.split(","))

        @api.get("/listen-later")
        def listen_later(user: CurrentUser = Depends(self.auth.required)):
            with self.db.read() as conn:
                rows = conn.execute(
                    f"SELECT {columns}, l.created_at AS saved_at FROM listen_later l "
                    "JOIN catalog_items c ON c.item_id = l.item_id WHERE l.user_id = ? ORDER BY l.created_at DESC",
                    (user.id,),
                ).fetchall()
            return [{**CatalogService._serialize(r), "saved_at": r["saved_at"]} for r in rows]

        @api.get("/listen-later/{item_id}")
        def is_saved(item_id: str, user: CurrentUser = Depends(self.auth.required)):
            with self.db.read() as conn:
                row = conn.execute(
                    "SELECT 1 FROM listen_later WHERE user_id = ? AND item_id = ?", (user.id, item_id)
                ).fetchone()
            return {"saved": row is not None}

        @api.post("/listen-later", status_code=status.HTTP_201_CREATED)
        def save(item: SavedItem, user: CurrentUser = Depends(save_limit)):
            with self.db.connect() as conn:
                self.catalog.ensure_item(conn, item.model_dump())
                conn.execute(
                    "INSERT INTO listen_later (user_id, item_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                    (user.id, item.item_id, utc_now()),
                )
            return {"saved": True}

        @api.delete("/listen-later/{item_id}")
        def unsave(item_id: str, user: CurrentUser = Depends(self.auth.required)):
            with self.db.connect() as conn:
                self.remove(conn, user.id, item_id)
            return {"saved": False}

        return api
