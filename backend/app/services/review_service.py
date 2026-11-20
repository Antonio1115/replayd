import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field

from app.db import utc_now
from app.security import CurrentUser
from app.services.base import Service
from app.services.catalog_service import CatalogService
from app.services.privacy import review_params, visible_review_sql
from app.services.profile_service import ProfileService

# Reviews joined with the shared users and catalog tables, so names and titles are always current.
REVIEW_SELECT = """
SELECT r.id, r.user_id, u.username, r.item_id, c.item_type, c.title, c.artist, c.artwork_url,
       r.rating, r.body, r.created_at, r.edited_at, CASE WHEN r.hidden_at IS NULL THEN 0 ELSE 1 END AS hidden,
       (SELECT COUNT(*) FROM review_likes l WHERE l.review_id = r.id) AS like_count
FROM reviews r
JOIN users u ON u.id = r.user_id
JOIN catalog_items c ON c.item_id = r.item_id
"""


class ReviewIn(BaseModel):
    item_id: str = Field(min_length=1, max_length=64)
    item_type: Literal["album", "song"]
    title: str = Field(min_length=1, max_length=300)
    artist: str = Field(min_length=1, max_length=300)
    artwork_url: str | None = Field(default=None, max_length=500)
    release_date: str | None = Field(default=None, max_length=40)
    rating: int = Field(ge=1, le=5)
    body: str = Field(default="", max_length=2000)


class ReviewEdit(BaseModel):
    rating: int = Field(ge=1, le=5)
    body: str = Field(default="", max_length=2000)


def with_avatars(
    profiles: ProfileService, conn: sqlite3.Connection, rows: list[sqlite3.Row], viewer_id: int | None = None
) -> list[dict]:
    """Add each author's current picture URL to a list of review rows, and whether the viewer liked it."""
    urls = profiles.avatar_urls(conn, [r["user_id"] for r in rows])
    liked: set[int] = set()
    if viewer_id is not None and rows:
        ids = [r["id"] for r in rows]
        liked = {
            row["review_id"]
            for row in conn.execute(
                f"SELECT review_id FROM review_likes WHERE user_id = ? AND review_id IN ({','.join('?' * len(ids))})",
                (viewer_id, *ids),
            )
        }
    return [
        {**dict(r), "hidden": bool(r["hidden"]), "avatar_url": urls.get(r["user_id"]), "liked_by_me": r["id"] in liked}
        for r in rows
    ]


class ReviewService(Service):
    name = "review"

    def __init__(
        self, *args, catalog: CatalogService, profiles: ProfileService, notifications=None, library=None, **kwargs
    ):
        super().__init__(*args, **kwargs)
        self.library = library  # reviewing something takes it off your listen-later list
        self.notifications = notifications  # tells authors about likes
        # Direct dependencies: a review updates catalog stats and the author's profile itself.
        self.catalog = catalog
        self.profiles = profiles
        self.write_limit = self.auth.limited(20, 600, "You're posting reviews too fast. Try again in a few minutes.")

    def init_schema(self) -> None:
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS reviews (
                id          {id},
                user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                item_id     TEXT NOT NULL REFERENCES catalog_items(item_id),
                rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
                body        TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_reviews_item ON reviews (item_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_reviews_user ON reviews (user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_reviews_created ON reviews (created_at);
            """
        )
        # Moderation: a hidden review disappears for everyone but its author and stops counting.
        for column in ("hidden_at", "hidden_reason"):
            if not self.db.has_column("reviews", column):
                with self.db.connect() as conn:
                    conn.execute(f"ALTER TABLE reviews ADD COLUMN {column} TEXT")

    # ---- called directly by the Moderation service, inside its transaction --------------

    def get(self, conn: sqlite3.Connection, review_id: int):
        return conn.execute(f"{REVIEW_SELECT} WHERE r.id = ?", (review_id,)).fetchone()

    def set_hidden(self, conn: sqlite3.Connection, review_id: int, reason: str | None) -> None:
        """Hide a review (with a reason) or unhide it (reason None)."""
        conn.execute(
            "UPDATE reviews SET hidden_at = ?, hidden_reason = ? WHERE id = ?",
            (utc_now() if reason is not None else None, reason, review_id),
        )

    def submit(self, user: CurrentUser, review: ReviewIn) -> dict:
        """Save a review and do all of its side effects before responding.
        Everything commits together, so the reviewer and every later reader
        see the new average, review count and feed entry at once."""
        created_at = utc_now()
        with self.db.connect() as conn:
            self.catalog.ensure_item(conn, review.model_dump())
            review_id = conn.execute(
                "INSERT INTO reviews (user_id, item_id, rating, body, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
                (user.id, review.item_id, review.rating, review.body.strip(), created_at),
            ).fetchone()["id"]
            self.catalog.record_rating(conn, review.item_id, review.rating)
            if self.library:
                self.library.remove(conn, user.id, review.item_id)
            self.profiles.touch_activity(conn, user.id, created_at)
            # Followers' feeds need no update: the feed is a query over follows + reviews.
            row = conn.execute(f"{REVIEW_SELECT} WHERE r.id = ?", (review_id,)).fetchone()
            return with_avatars(self.profiles, conn, [row], user.id)[0]

    def _own_review(self, conn: sqlite3.Connection, user: CurrentUser, review_id: int):
        row = conn.execute("SELECT id, user_id, item_id FROM reviews WHERE id = ?", (review_id,)).fetchone()
        if row is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
        if row["user_id"] != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only change your own reviews")
        return row

    def edit(self, user: CurrentUser, review_id: int, change: ReviewEdit) -> dict:
        """Change your rating or text. The album's average is rebuilt in the same transaction."""
        with self.db.connect() as conn:
            row = self._own_review(conn, user, review_id)
            conn.execute(
                "UPDATE reviews SET rating = ?, body = ?, edited_at = ? WHERE id = ?",
                (change.rating, change.body.strip(), utc_now(), review_id),
            )
            self.catalog.recompute_rating(conn, row["item_id"])
            updated = conn.execute(f"{REVIEW_SELECT} WHERE r.id = ?", (review_id,)).fetchone()
            return with_avatars(self.profiles, conn, [updated], user.id)[0]

    def delete(self, user: CurrentUser, review_id: int) -> None:
        """Delete your review and take it out of the album's average, together."""
        with self.db.connect() as conn:
            row = self._own_review(conn, user, review_id)
            conn.execute("DELETE FROM reviews WHERE id = ?", (review_id,))
            # Open reports about it stay in the Moderation service's table; its queue skips deleted reviews.
            self.catalog.recompute_rating(conn, row["item_id"])

    def _query(self, sql: str, params: tuple, viewer: CurrentUser | None = None) -> list[dict]:
        with self.db.read() as conn:
            return with_avatars(self.profiles, conn, conn.execute(sql, params).fetchall(), viewer.id if viewer else None)

    def set_liked(self, user: CurrentUser, review_id: int, like: bool) -> dict:
        """Like or unlike a review you can see (not your own)."""
        with self.db.connect() as conn:
            row = conn.execute(
                f"SELECT r.id, r.user_id FROM reviews r WHERE r.id = ? AND {visible_review_sql('r')}",
                (review_id, *review_params(user)),
            ).fetchone()
            if row is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
            if row["user_id"] == user.id:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't like your own review")
            if like:
                added = conn.execute(
                    "INSERT INTO review_likes (review_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                    (review_id, user.id, utc_now()),
                ).rowcount
                if added and self.notifications:
                    self.notifications.notify(conn, row["user_id"], "like", user.id, review_id)
            else:
                conn.execute("DELETE FROM review_likes WHERE review_id = ? AND user_id = ?", (review_id, user.id))
                if self.notifications:
                    self.notifications.unnotify(conn, row["user_id"], "like", user.id, review_id)
            count = conn.execute("SELECT COUNT(*) AS n FROM review_likes WHERE review_id = ?", (review_id,)).fetchone()["n"]
        return {"liked_by_me": like, "like_count": count}

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/reviews", tags=["reviews"])

        @api.post("", status_code=status.HTTP_201_CREATED)
        def submit_review(review: ReviewIn, user: CurrentUser = Depends(self.write_limit)):
            return self.submit(user, review)

        @api.put("/{review_id}")
        def edit_review(review_id: int, change: ReviewEdit, user: CurrentUser = Depends(self.write_limit)):
            return self.edit(user, review_id, change)

        @api.delete("/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
        def delete_review(review_id: int, user: CurrentUser = Depends(self.auth.required)):
            self.delete(user, review_id)
            return Response(status_code=status.HTTP_204_NO_CONTENT)

        visible = visible_review_sql("r")

        @api.get("/recent")
        def recent_reviews(
            limit: int = Query(30, ge=1, le=100), viewer: CurrentUser | None = Depends(self.auth.optional)
        ):
            return self._query(
                f"{REVIEW_SELECT} WHERE {visible} ORDER BY r.created_at DESC LIMIT ?", (*review_params(viewer), limit),
                viewer,
            )

        like_limit = self.auth.limited(200, 3600, "You're liking a lot of reviews. Try again later.")

        @api.post("/{review_id}/like")
        def like(review_id: int, user: CurrentUser = Depends(like_limit)):
            return self.set_liked(user, review_id, True)

        @api.delete("/{review_id}/like")
        def unlike(review_id: int, user: CurrentUser = Depends(self.auth.required)):
            return self.set_liked(user, review_id, False)

        @api.get("/item/{item_id}")
        def item_reviews(
            item_id: str,
            sort: str = Query("recent", pattern="^(recent|popular)$"),
            viewer: CurrentUser | None = Depends(self.auth.optional),
        ):
            """An album's reviews, newest first, or most-liked first with sort=popular."""
            order = "like_count DESC, r.created_at DESC" if sort == "popular" else "r.created_at DESC"
            return self._query(
                f"{REVIEW_SELECT} WHERE r.item_id = ? AND {visible} ORDER BY {order}",
                (item_id, *review_params(viewer)),
                viewer,
            )

        @api.get("/user/{username}")
        def user_reviews(username: str, viewer: CurrentUser | None = Depends(self.auth.optional)):
            return self._query(
                f"{REVIEW_SELECT} WHERE lower(u.username) = lower(?) AND {visible} ORDER BY r.created_at DESC",
                (username, *review_params(viewer)),
                viewer,
            )

        return api
