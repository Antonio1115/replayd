import asyncio
import logging
from collections import deque

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.db import utc_now
from app.push import TOKEN_PATTERN, PushSender
from app.security import CurrentUser
from app.services.base import Service
from app.services.privacy import block_state

KINDS = ("follow", "friend_request", "friend_accept", "like")
log = logging.getLogger("replayd.notifications")

PUSH_TEXT = {
    "follow": lambda name, title: f"{name} started following you",
    "friend_request": lambda name, title: f"{name} sent you a friend request",
    "friend_accept": lambda name, title: f"{name} accepted your friend request",
    "like": lambda name, title: f"{name} liked your review of {title}" if title else f"{name} liked your review",
}


class DeviceIn(BaseModel):
    token: str = Field(min_length=10, max_length=250)
    platform: str = Field(default="ios", pattern="^(ios|android)$")


class DeviceOut(BaseModel):
    token: str = Field(min_length=10, max_length=250)


class NotificationService(Service):
    """Notifications: new followers, friend requests, accepted requests, and likes on your reviews.

    Owns the `notifications` table (migration 0009). The Profile, Friend and Review services call
    `notify` / `unnotify` directly, inside the same transaction as the follow, request or like, so a
    notification exists exactly when the thing it's about does. Nothing is sent between people who have
    blocked each other, and undoing an action (unfollow, unlike, cancelled request) removes its notification.
    """

    name = "notifications"

    def __init__(self, *args, push: PushSender | None = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.push = push or PushSender(enabled=False)
        # New notifications waiting to go out as pushes. Sent shortly after, outside the request, and only
        # if the notification still exists then (so an undo, or a rolled-back request, sends nothing).
        self.outbox: deque[int] = deque(maxlen=10_000)
        self.push_interval = 2.0  # seconds between sending batches

    # ---- called directly by other services, inside their transaction --------------------

    def notify(self, conn, recipient: int, kind: str, actor: int, review_id: int | None = None) -> None:
        if recipient == actor or block_state(conn, recipient, actor) != "none":
            return
        # Liking, unliking and liking again makes one fresh notification, not a pile of them.
        self.unnotify(conn, recipient, kind, actor, review_id)
        notification_id = conn.execute(
            "INSERT INTO notifications (user_id, kind, actor_id, review_id, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
            (recipient, kind, actor, review_id, utc_now()),
        ).fetchone()["id"]
        self.outbox.append(notification_id)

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

    # ---- push notifications --------------------------------------------------------------

    async def send_pending(self) -> int:
        """Turn queued notifications into pushes for each of the recipient's phones. Returns how many
        messages were sent."""
        ids = []
        while self.outbox:
            ids.append(self.outbox.popleft())
        if not ids:
            return 0
        with self.db.read() as conn:
            rows = conn.execute(
                "SELECT n.id, n.kind, n.user_id, n.review_id, p.display_name, p.username, c.title, r.item_id "
                "FROM notifications n JOIN profiles p ON p.user_id = n.actor_id "
                "LEFT JOIN reviews r ON r.id = n.review_id LEFT JOIN catalog_items c ON c.item_id = r.item_id "
                f"WHERE n.id IN ({','.join('?' * len(ids))}) AND n.read_at IS NULL",
                ids,
            ).fetchall()
            recipients = sorted({r["user_id"] for r in rows})
            devices = conn.execute(
                f"SELECT token, user_id FROM push_devices WHERE user_id IN ({','.join('?' * len(recipients))})",
                recipients,
            ).fetchall() if recipients else []
        tokens: dict[int, list[str]] = {}
        for d in devices:
            tokens.setdefault(d["user_id"], []).append(d["token"])
        messages = []
        for r in rows:
            # Where tapping the notification should go in the app.
            url = (f"/item/{r['item_id']}" if r["kind"] == "like" and r["item_id"]
                   else "/friends" if r["kind"] == "friend_request" else f"/u/{r['username']}")
            body = PUSH_TEXT[r["kind"]](r["display_name"] or r["username"], r["title"])
            for token in tokens.get(r["user_id"], []):
                messages.append({"to": token, "title": "Replayd", "body": body, "sound": "default", "data": {"url": url}})
        dead = await self.push.send(messages)
        if dead:
            with self.db.connect() as conn:
                conn.executemany("DELETE FROM push_devices WHERE token = ?", [(t,) for t in dead])
        return len(messages)

    async def on_startup(self) -> None:
        """Send pushes in the background, a moment after each notification is created."""
        while True:
            await asyncio.sleep(self.push_interval)
            try:
                await self.send_pending()
            except Exception:  # never let one bad batch stop pushes for good
                log.exception("Push notifications failed")

    def register_device(self, user: CurrentUser, device: DeviceIn) -> None:
        if not TOKEN_PATTERN.match(device.token):
            raise HTTPException(422, "That isn't an Expo push token")
        with self.db.connect() as conn:
            # A phone that changes hands (log out, someone else logs in) moves to the new account.
            conn.execute(
                "INSERT INTO push_devices (token, user_id, platform, created_at) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform",
                (device.token, user.id, device.platform, utc_now()),
            )

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/notifications", tags=["notifications"])

        @api.post("/devices", status_code=204)
        def register_device(device: DeviceIn, user: CurrentUser = Depends(self.auth.required)):
            """The app registers this phone for push notifications after login."""
            self.register_device(user, device)

        @api.post("/devices/remove", status_code=204)
        def remove_device(device: DeviceOut, user: CurrentUser = Depends(self.auth.required)):
            """The app calls this when you log out, so the phone stops getting your notifications."""
            with self.db.connect() as conn:
                conn.execute("DELETE FROM push_devices WHERE token = ? AND user_id = ?", (device.token, user.id))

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
