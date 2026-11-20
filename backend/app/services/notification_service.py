from fastapi import APIRouter, Depends, Query

from app.db import utc_now
from app.security import CurrentUser
from app.services.base import Service
from app.services.privacy import block_state

KINDS = ("follow", "friend_request", "friend_accept", "like")


class NotificationService(Service):
    """Notifications: new followers, friend requests, accepted requests, and likes on your reviews.

    Owns the `notifications` table (migration 0009). The Profile, Friend and Review services call
    `notify` / `unnotify` directly, inside the same transaction as the follow, request or like, so a
    notification exists exactly when the thing it's about does. Nothing is sent between people who have
    blocked each other, and undoing an action (unfollow, unlike, cancelled request) removes its notification.
    """

    name = "notifications"

    # ---- called directly by other services, inside their transaction --------------------

    @staticmethod
    def notify(conn, recipient: int, kind: str, actor: int, review_id: int | None = None) -> None:
        if recipient == actor or block_state(conn, recipient, actor) != "none":
            return
        # Liking, unliking and liking again makes one fresh notification, not a pile of them.
        NotificationService.unnotify(conn, recipient, kind, actor, review_id)
        conn.execute(
            "INSERT INTO notifications (user_id, kind, actor_id, review_id, created_at) VALUES (?, ?, ?, ?, ?)",
            (recipient, kind, actor, review_id, utc_now()),
        )

    @staticmethod
    def unnotify(conn, recipient: int, kind: str, actor: int, review_id: int | None = None) -> None:
        about_review = "review_id = ?" if review_id is not None else "review_id IS NULL"
        conn.execute(
            f"DELETE FROM notifications WHERE user_id = ? AND kind = ? AND actor_id = ? AND {about_review}",
            (recipient, kind, actor, *([review_id] if review_id is not None else [])),
        )

    # ---- reading ------------------------------------------------------------------------

    _VISIBLE = (
        "n.user_id = ? AND EXISTS (SELECT 1 FROM users au WHERE au.id = n.actor_id AND au.suspended_at IS NULL) "
        "AND NOT EXISTS (SELECT 1 FROM blocks bk WHERE (bk.blocker_id = n.user_id AND bk.blocked_id = n.actor_id) "
        "OR (bk.blocker_id = n.actor_id AND bk.blocked_id = n.user_id))"
    )

    def list_for(self, user: CurrentUser, limit: int) -> list[dict]:
        with self.db.read() as conn:
            rows = conn.execute(
                "SELECT n.id, n.kind, n.created_at, n.read_at, n.review_id, p.user_id AS actor_id, p.username, "
                "p.display_name, r.item_id, c.title FROM notifications n "
                "JOIN profiles p ON p.user_id = n.actor_id "
                "LEFT JOIN reviews r ON r.id = n.review_id LEFT JOIN catalog_items c ON c.item_id = r.item_id "
                f"WHERE {self._VISIBLE} ORDER BY n.created_at DESC, n.id DESC LIMIT ?",
                (user.id, limit),
            ).fetchall()
            avatars = self._avatars(conn, [r["actor_id"] for r in rows])
        return [
            {
                "id": r["id"],
                "kind": r["kind"],
                "created_at": r["created_at"],
                "read": r["read_at"] is not None,
                "actor": {"username": r["username"], "display_name": r["display_name"], "avatar_url": avatars.get(r["actor_id"])},
                "review": {"id": r["review_id"], "item_id": r["item_id"], "title": r["title"]} if r["review_id"] else None,
            }
            for r in rows
        ]

    @staticmethod
    def _avatars(conn, user_ids: list[int]) -> dict[int, str]:
        from app.services.profile_service import avatar_url

        ids = sorted(set(user_ids))
        if not ids:
            return {}
        rows = conn.execute(
            "SELECT a.user_id, p.username, a.updated_at FROM profile_avatars a JOIN profiles p ON p.user_id = a.user_id "
            f"WHERE a.user_id IN ({','.join('?' * len(ids))})",
            ids,
        ).fetchall()
        return {r["user_id"]: avatar_url(r["username"], r["updated_at"]) for r in rows}

    def unread_count(self, user: CurrentUser) -> int:
        with self.db.read() as conn:
            return conn.execute(
                f"SELECT COUNT(*) AS n FROM notifications n WHERE {self._VISIBLE} AND n.read_at IS NULL", (user.id,)
            ).fetchone()["n"]

    def mark_read(self, user: CurrentUser) -> None:
        with self.db.connect() as conn:
            conn.execute("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", (utc_now(), user.id))
            # Keep the table small: read notifications older than 90 days go.
            conn.execute(
                "DELETE FROM notifications WHERE user_id = ? AND read_at IS NOT NULL AND created_at < ?",
                (user.id, _days_ago(90)),
            )

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/notifications", tags=["notifications"])

        @api.get("")
        def notifications(limit: int = Query(50, ge=1, le=100), user: CurrentUser = Depends(self.auth.required)):
            return self.list_for(user, limit)

        @api.get("/unread-count")
        def unread(user: CurrentUser = Depends(self.auth.required)):
            return {"count": self.unread_count(user)}

        @api.post("/read", status_code=204)
        def read(user: CurrentUser = Depends(self.auth.required)):
            self.mark_read(user)

        return api


def _days_ago(days: int) -> str:
    from datetime import datetime, timedelta, timezone

    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
