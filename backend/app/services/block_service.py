import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.db import utc_now
from app.security import CurrentUser
from app.services.base import Service
from app.services.friend_service import FriendService
from app.services.profile_service import ProfileService


class BlockService(Service):
    """Blocking: when you block someone, neither of you sees the other's profile, reviews or activity,
    and neither can follow or friend the other.

    Owns the `blocks` table (created by migration 0003). Blocking calls the Profile and Friend services
    directly, in the same transaction, to remove any follows and friendship between the two people. The
    "hide it from each other" rule lives in privacy.py, applied wherever reviews and people are listed.
    """

    name = "blocks"

    def __init__(self, *args, profiles: ProfileService, friends: FriendService, **kwargs):
        super().__init__(*args, **kwargs)
        self.profiles = profiles
        self.friends = friends

    def _target(self, conn: sqlite3.Connection, username: str, user: CurrentUser) -> int:
        target = self.profiles.user_id(conn, username)
        if target == user.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't block yourself")
        return target

    def block(self, user: CurrentUser, username: str) -> None:
        with self.db.connect() as conn:
            target = self._target(conn, username, user)
            conn.execute(
                "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                (user.id, target, utc_now()),
            )
            self.profiles.remove_follows_between(conn, user.id, target)
            self.friends.remove_friendship(conn, user.id, target)

    def unblock(self, user: CurrentUser, username: str) -> None:
        with self.db.connect() as conn:
            target = self._target(conn, username, user)
            conn.execute("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?", (user.id, target))

    def blocked_by(self, user: CurrentUser) -> list[dict]:
        with self.db.read() as conn:
            rows = conn.execute(
                "SELECT p.user_id, p.username, p.display_name, b.created_at FROM blocks b "
                "JOIN profiles p ON p.user_id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC",
                (user.id,),
            ).fetchall()
            urls = self.profiles.avatar_urls(conn, [r["user_id"] for r in rows])
            return [{**dict(r), "avatar_url": urls.get(r["user_id"])} for r in rows]

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/blocks", tags=["blocks"])
        block_limit = self.auth.limited(60, 3600, "You've blocked a lot of accounts. Try again later.")

        @api.get("")
        def my_blocks(user: CurrentUser = Depends(self.auth.required)):
            return self.blocked_by(user)

        @api.post("/{username}", status_code=status.HTTP_204_NO_CONTENT)
        def block(username: str, user: CurrentUser = Depends(block_limit)):
            self.block(user, username)

        @api.delete("/{username}", status_code=status.HTTP_204_NO_CONTENT)
        def unblock(username: str, user: CurrentUser = Depends(self.auth.required)):
            self.unblock(user, username)

        return api
