import hashlib
import re
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app import config
from app.db import IntegrityError, utc_now
from app.email import Email
from app.security import CurrentUser, RateLimiter, client_ip, verify_password
from app.services.auth_service import MIN_PASSWORD_LENGTH, AuthService
from app.services.base import Service

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VERIFY_SECONDS = 24 * 3600
RESET_SECONDS = 3600


class EmailChange(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class TokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class ForgotPassword(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ResetPassword(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=128)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class EmailService(Service):
    """Email addresses, verification links and password resets.

    Owns `user_emails` and `email_tokens` (migration 0006). Resetting a password calls the Auth service
    directly to set the new password and end every session, in the same transaction that uses up the
    link. Links are random tokens stored only as hashes, valid for a day (verify) or an hour (reset),
    and usable once.
    """

    name = "email"

    def __init__(self, *args, accounts: AuthService, mailer, **kwargs):
        super().__init__(*args, **kwargs)
        self.accounts = accounts
        self.mailer = mailer
        self.forgot_by_ip = RateLimiter(5, 3600)
        self.forgot_by_email = RateLimiter(3, 3600)

    # ---- helpers ------------------------------------------------------------------------

    @staticmethod
    def _normalize(email: str) -> str:
        email = email.strip()
        if not EMAIL_PATTERN.match(email):
            raise HTTPException(422, "That doesn't look like an email address")
        return email

    def _base_url(self, request: Request) -> str:
        return config.site_url(request)

    def _new_token(self, conn, user_id: int, purpose: str, email: str, ttl: int) -> str:
        token = secrets.token_urlsafe(32)
        # One live link per purpose: a new one replaces the old.
        conn.execute("DELETE FROM email_tokens WHERE user_id = ? AND purpose = ?", (user_id, purpose))
        conn.execute(
            "INSERT INTO email_tokens (token_hash, user_id, purpose, email, expires_at) VALUES (?, ?, ?, ?, ?)",
            (_hash(token), user_id, purpose, email, time.time() + ttl),
        )
        return token

    def _use_token(self, conn, token: str, purpose: str):
        row = conn.execute(
            "SELECT user_id, email, expires_at, used_at FROM email_tokens WHERE token_hash = ? AND purpose = ?",
            (_hash(token), purpose),
        ).fetchone()
        if row is None or row["used_at"] or row["expires_at"] < time.time():
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "This link has expired or was already used. Ask for a new one.")
        conn.execute("UPDATE email_tokens SET used_at = ? WHERE token_hash = ?", (utc_now(), _hash(token)))
        return row

    def _send_verification(self, conn, user: CurrentUser, email: str, request: Request) -> None:
        token = self._new_token(conn, user.id, "verify", email, VERIFY_SECONDS)
        # After "#": browsers never send that part to the server, so the token stays out of access logs.
        link = f"{self._base_url(request)}/verify-email#token={token}"
        self.mailer.send(Email(
            to=email,
            subject="Confirm your email for Replayd",
            text=f"Hi {user.username},\n\nConfirm this is your email address for Replayd:\n{link}\n\n"
                 "The link works for 24 hours. If you didn't ask for this, you can ignore this email.",
        ))

    # ---- actions ------------------------------------------------------------------------

    def status_for(self, user: CurrentUser) -> dict:
        with self.db.read() as conn:
            row = conn.execute("SELECT email, verified_at FROM user_emails WHERE user_id = ?", (user.id,)).fetchone()
        return {
            "email": row["email"] if row else None,
            "verified": bool(row and row["verified_at"]),
            "delivers": self.mailer.delivers,  # False when emails only go to the server log
        }

    def set_email(self, user: CurrentUser, change: EmailChange, request: Request) -> dict:
        email = self._normalize(change.email)
        with self.db.read() as conn:
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user.id,)).fetchone()
        if not verify_password(change.password, row["password_hash"]):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Password is incorrect")
        try:
            with self.db.connect() as conn:
                conn.execute(
                    "INSERT INTO user_emails (user_id, email, verified_at, updated_at) VALUES (?, ?, NULL, ?) "
                    "ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, verified_at = NULL, updated_at = excluded.updated_at",
                    (user.id, email, utc_now()),
                )
                self._send_verification(conn, user, email, request)
        except IntegrityError:
            raise HTTPException(status.HTTP_409_CONFLICT, "Another account already uses that email")
        return self.status_for(user)

    def resend(self, user: CurrentUser, request: Request) -> dict:
        with self.db.connect() as conn:
            row = conn.execute("SELECT email, verified_at FROM user_emails WHERE user_id = ?", (user.id,)).fetchone()
            if row is None or row["verified_at"]:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "There's nothing to confirm")
            self._send_verification(conn, user, row["email"], request)
        return self.status_for(user)

    def verify(self, token: str) -> dict:
        with self.db.connect() as conn:
            row = self._use_token(conn, token, "verify")
            updated = conn.execute(
                "UPDATE user_emails SET verified_at = ? WHERE user_id = ? AND email = ?",
                (utc_now(), row["user_id"], row["email"]),
            ).rowcount
            if not updated:  # the address was changed after this link was sent
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "This link is for an email address you've since changed.")
        return {"verified": True, "email": row["email"]}

    def forgot(self, body: ForgotPassword, request: Request) -> None:
        """Sends a reset link if a verified address matches. Answers the same either way, so it can't be
        used to find out which emails have accounts."""
        email = body.email.strip().lower()
        ip = client_ip(request)
        if self.forgot_by_ip.retry_after(ip) or self.forgot_by_email.retry_after(email):
            return  # quietly: the answer is the same as for a successful request
        self.forgot_by_ip.hit(ip)
        self.forgot_by_email.hit(email)
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT e.user_id, e.email, u.username FROM user_emails e JOIN users u ON u.id = e.user_id "
                "WHERE lower(e.email) = ? AND e.verified_at IS NOT NULL AND u.suspended_at IS NULL",
                (email,),
            ).fetchone()
            if row is None:
                return
            token = self._new_token(conn, row["user_id"], "reset", row["email"], RESET_SECONDS)
        link = f"{self._base_url(request)}/reset-password#token={token}"
        self.mailer.send(Email(
            to=row["email"],
            subject="Reset your Replayd password",
            text=f"Hi {row['username']},\n\nSomeone (hopefully you) asked to reset your Replayd password. "
                 f"Choose a new one here:\n{link}\n\nThe link works for 1 hour. If you didn't ask, ignore this "
                 "email; your password stays the same.",
        ))

    def reset(self, body: ResetPassword) -> None:
        with self.db.connect() as conn:
            row = self._use_token(conn, body.token, "reset")
            user = conn.execute("SELECT id, username FROM users WHERE id = ?", (row["user_id"],)).fetchone()
            self.accounts.check_new_password(user["username"], body.new_password)
            # Same transaction: new password, every session ended, link used up.
            self.accounts.set_password(conn, user["id"], body.new_password)

    # ---- routes -------------------------------------------------------------------------

    def routes(self) -> APIRouter:
        api = APIRouter(tags=["email"])
        email_limit = self.auth.limited(10, 3600, "Too many email changes. Try again later.")

        @api.get("/api/account/email")
        def email_status(user: CurrentUser = Depends(self.auth.required)):
            return self.status_for(user)

        @api.put("/api/account/email")
        def set_email(change: EmailChange, request: Request, user: CurrentUser = Depends(email_limit)):
            """Add or change your email. Needs your password; sends a confirmation link."""
            return self.set_email(user, change, request)

        @api.post("/api/account/email/resend")
        def resend(request: Request, user: CurrentUser = Depends(email_limit)):
            return self.resend(user, request)

        @api.post("/api/auth/email/verify")
        def verify(body: TokenIn):
            return self.verify(body.token)

        @api.post("/api/auth/password/forgot", status_code=status.HTTP_202_ACCEPTED)
        def forgot(body: ForgotPassword, request: Request):
            self.forgot(body, request)
            return {"sent": True}

        @api.post("/api/auth/password/reset", status_code=status.HTTP_204_NO_CONTENT)
        def reset(body: ResetPassword):
            self.reset(body)

        return api
