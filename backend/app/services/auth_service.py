import re
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app import config, security, totp
from app.passwords import BreachChecker
from app.db import Database, IntegrityError, utc_now
from app.security import (
    APP_CLIENT_HEADER,
    APP_IDLE_SECONDS,
    APP_TOKEN_TTL_SECONDS,
    SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    CurrentUser,
    RateLimiter,
    client_ip,
    describe_device,
    hash_password,
    hash_session_id,
    needs_rehash,
    new_session_id,
    session_token,
    verify_password,
)
from app.services.base import Service
from app.services.profile_service import ProfileService

USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_]{3,20}$")
MIN_PASSWORD_LENGTH = 8

# Limits on guessing passwords and creating accounts. In memory, so they apply per server process.
FAILED_LOGINS_PER_ACCOUNT = 5  # per username and computer, per 15 minutes
FAILED_LOGINS_PER_COMPUTER = 20  # across all usernames, per 15 minutes
SIGNUPS_PER_COMPUTER = 10  # per hour


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=20)
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=128)
    # "I'm 13 or older and agree to the Terms and Privacy Policy", ticked on the sign-up form.
    accept_terms: bool = False


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=128)


class TwoFactorLogin(BaseModel):
    challenge: str = Field(min_length=1, max_length=500)
    code: str = Field(min_length=6, max_length=20)  # a 6-digit code, or a recovery code like "7f3k-9q2m"


class TwoFactorCode(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class TwoFactorDisable(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    code: str = Field(min_length=6, max_length=20)


TWO_FACTOR_CHALLENGE_SECONDS = 5 * 60
RECOVERY_CODE_COUNT = 10


class LoginRequest(BaseModel):
    # Password rules apply when signing up, not when logging in (older accounts may predate them).
    username: str = Field(min_length=1, max_length=20)
    password: str = Field(min_length=1, max_length=128)


def ensure_users_table(db: Database) -> None:
    """Create the users and sessions tables, or add columns to a database made before they existed."""
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id            {id},
            username      TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            is_admin      INTEGER NOT NULL DEFAULT 0,
            created_at    TEXT NOT NULL
        );
        -- Usernames are unique regardless of case ("Alice" and "alice" are the same person).
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (lower(username));
        CREATE TABLE IF NOT EXISTS sessions (
            id_hash    TEXT PRIMARY KEY,
            user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL,
            expires_at {real} NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
        """
    )
    for column, definition in (
        ("is_admin", "INTEGER NOT NULL DEFAULT 0"),
        ("suspended_at", "TEXT"),  # set by moderators; suspended accounts can't log in
        ("suspended_reason", "TEXT"),
    ):
        if not db.has_column("users", column):
            with db.connect() as conn:
                conn.execute(f"ALTER TABLE users ADD COLUMN {column} {definition}")


def set_admin(db: Database, username: str, is_admin: bool) -> bool:
    """Grant or remove admin access. Returns False if the user does not exist."""
    with db.connect() as conn:
        return (
            conn.execute(
                "UPDATE users SET is_admin = ? WHERE lower(username) = lower(?)", (int(is_admin), username)
            ).rowcount
            == 1
        )


def list_admins(db: Database) -> list[str]:
    with db.read() as conn:
        return [r["username"] for r in conn.execute("SELECT username FROM users WHERE is_admin = 1 ORDER BY username")]


_STAND_IN = {}


def _stand_in_hash() -> str:
    """A hash of a random password with the current settings, made once and reused."""
    key = security.PBKDF2_ITERATIONS
    if key not in _STAND_IN:
        _STAND_IN[key] = hash_password(secrets.token_urlsafe(16))
    return _STAND_IN[key]


class AuthService(Service):
    name = "auth"

    def __init__(
        self, *args, profiles: ProfileService, admin: tuple[str, str] | None = None,
        breaches: BreachChecker | None = None, **kwargs,
    ):
        super().__init__(*args, **kwargs)
        self.profiles = profiles  # direct dependency: sign-up creates the profile
        self.bootstrap_admin = admin
        self.breaches = breaches or BreachChecker(enabled=False)
        self.login_attempts = RateLimiter(FAILED_LOGINS_PER_ACCOUNT, 15 * 60)
        self.login_attempts_by_ip = RateLimiter(FAILED_LOGINS_PER_COMPUTER, 15 * 60)
        self.signups = RateLimiter(SIGNUPS_PER_COMPUTER, 60 * 60)
        self.code_attempts = RateLimiter(FAILED_LOGINS_PER_ACCOUNT, 15 * 60)  # wrong 2FA codes, per account

    def init_schema(self) -> None:
        ensure_users_table(self.db)

    def seed(self) -> None:
        """Create the admin account named by REPLAYD_ADMIN_USERNAME / REPLAYD_ADMIN_PASSWORD, if set.
        There is no built-in admin with a default password."""
        if not self.bootstrap_admin:
            return
        username, password = self.bootstrap_admin
        with self.db.connect() as conn:
            existing = conn.execute("SELECT id FROM users WHERE lower(username) = lower(?)", (username,)).fetchone()
            if existing:
                conn.execute("UPDATE users SET is_admin = 1 WHERE id = ?", (existing["id"],))
                return
            # A new admin follows the same rules as everyone else's sign-up.
            if not USERNAME_PATTERN.match(username):
                raise config.ConfigError(
                    f"REPLAYD_ADMIN_USERNAME {username!r} isn't a valid username: use 3-20 letters, numbers "
                    "or underscores."
                )
            if len(password) < MIN_PASSWORD_LENGTH or password.lower() == username.lower():
                raise config.ConfigError(
                    f"REPLAYD_ADMIN_PASSWORD must be at least {MIN_PASSWORD_LENGTH} characters and not the username."
                )
            created_at = utc_now()
            user_id = conn.execute(
                "INSERT INTO users (username, password_hash, is_admin, created_at) VALUES (?, ?, 1, ?) RETURNING id",
                (username, hash_password(password), created_at),
            ).fetchone()["id"]
            # Same transaction as a normal sign-up: the account and its profile exist together.
            self.profiles.create_profile(conn, user_id, username, created_at)

    # ---- called directly by the Moderation service, inside its transaction --------------

    @staticmethod
    def set_suspended(conn, user_id: int, reason: str | None) -> None:
        """Suspend an account (with a reason) or lift the suspension (reason None). Suspending also
        ends every session, so the person is logged out everywhere at once."""
        conn.execute(
            "UPDATE users SET suspended_at = ?, suspended_reason = ? WHERE id = ?",
            (utc_now() if reason is not None else None, reason, user_id),
        )
        if reason is not None:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    # ---- sessions ----------------------------------------------------------------------

    @staticmethod
    def _user(row) -> CurrentUser:
        return CurrentUser(id=row["id"], username=row["username"], is_admin=bool(row["is_admin"]))

    @staticmethod
    def _public(user: CurrentUser) -> dict:
        return {"id": user.id, "username": user.username, "is_admin": user.is_admin}

    def _start_session(self, conn, user: CurrentUser, request: Request, response: Response) -> dict:
        # The mobile app identifies itself with a header; its login lasts much longer (see security.py) and
        # it names the device itself ("iPhone 15 - iOS 18"), since its user agent says little.
        app = request.headers.get(APP_CLIENT_HEADER) == "app"
        session_id = new_session_id()
        now = utc_now()
        device = (
            (request.headers.get("x-replayd-device") or "Replayd app").strip()[:60]
            if app else describe_device(request.headers.get("user-agent"))
        )
        conn.execute(
            "INSERT INTO sessions (id_hash, user_id, created_at, expires_at, device, last_seen_at, client) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (hash_session_id(session_id), user.id, now,
             time.time() + (APP_IDLE_SECONDS if app else SESSION_TTL_SECONDS), device, now, "app" if app else "web"),
        )
        # Expired sessions are cleaned up whenever someone logs in.
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (time.time(),))
        token = self.auth.signer.issue_session(session_id, APP_TOKEN_TTL_SECONDS if app else SESSION_TTL_SECONDS)
        if not app:  # the app keeps its token in the phone's secure storage instead of a cookie
            response.set_cookie(
                SESSION_COOKIE,
                token,
                max_age=SESSION_TTL_SECONDS,
                httponly=True,  # page scripts can't read it
                samesite="lax",  # not sent with requests from other sites' forms
                # Only sent over HTTPS once deployed. Behind a proxy the scheme comes from X-Forwarded-Proto.
                secure=config.IS_PRODUCTION or request.url.scheme == "https",
                path="/",
            )
        # The token is also returned for API clients; the web app relies on the cookie.
        return {"token": token, "user": self._public(user)}

    @staticmethod
    def _clear_cookie(response: Response) -> None:
        response.delete_cookie(SESSION_COOKIE, path="/")

    # ---- actions -----------------------------------------------------------------------

    def register(
        self, username: str, password: str, request: Request, response: Response, accept_terms: bool = False
    ) -> dict:
        if not accept_terms:
            raise HTTPException(422, "Please confirm you're 13 or older and agree to the Terms of Service.")
        ip = client_ip(request)
        if wait := self.signups.retry_after(ip):
            raise HTTPException(429, "Too many new accounts from this computer. Try again later.",
                                headers={"Retry-After": str(wait)})
        if not USERNAME_PATTERN.match(username):
            raise HTTPException(422, "Username may only contain letters, numbers and underscores")
        self._check_new_password(username, password)
        created_at = utc_now()
        try:
            with self.db.connect() as conn:
                user_id = conn.execute(
                    "INSERT INTO users (username, password_hash, created_at, terms_accepted_at) VALUES (?, ?, ?, ?) RETURNING id",
                    (username, hash_password(password), created_at, created_at),
                ).fetchone()["id"]
                # Same transaction: the account and its profile exist together or not at all.
                self.profiles.create_profile(conn, user_id, username, created_at)
                session = self._start_session(conn, CurrentUser(id=user_id, username=username), request, response)
        except IntegrityError:
            raise HTTPException(status.HTTP_409_CONFLICT, "Username is already taken")
        self.signups.hit(ip)
        return session

    def login(self, username: str, password: str, request: Request, response: Response) -> dict:
        ip = client_ip(request)
        account_key = f"{username.lower()}|{ip}"
        wait = max(self.login_attempts.retry_after(account_key), self.login_attempts_by_ip.retry_after(ip))
        if wait:
            raise HTTPException(429, f"Too many failed logins. Try again in {max(1, wait // 60)} min.",
                                headers={"Retry-After": str(wait)})
        with self.db.connect() as conn:
            row = conn.execute(
                "SELECT id, username, is_admin, password_hash, suspended_at, totp_enabled_at FROM users "
                "WHERE lower(username) = lower(?)",
                (username,),
            ).fetchone()
            # With no such user, still check the password against a stand-in hash, so a wrong username
            # takes as long to reject as a wrong password and can't be used to find which usernames exist.
            stored = row["password_hash"] if row else _stand_in_hash()
            if not verify_password(password, stored) or row is None:
                self.login_attempts.hit(account_key)
                self.login_attempts_by_ip.hit(ip)
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid username or password")
            if row["suspended_at"]:
                raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been suspended.")
            if needs_rehash(row["password_hash"]):  # upgrade older, weaker hashes while we have the password
                conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(password), row["id"]))
            self.login_attempts.reset(account_key)
            if row["totp_enabled_at"]:
                # The password was right; now the code. Nothing is logged in until it checks out.
                challenge = self.auth.signer.sign_claims({"2fa": row["id"]}, TWO_FACTOR_CHALLENGE_SECONDS)
                return {"two_factor_required": True, "challenge": challenge}
            return self._start_session(conn, self._user(row), request, response)

    # ---- two-factor login ---------------------------------------------------------------

    def _check_code(self, conn, user_id: int, code: str) -> bool:
        """A current authenticator code, or an unused recovery code (which is then used up)."""
        row = conn.execute("SELECT totp_secret, totp_last_step FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row or not row["totp_secret"]:
            return False
        step = totp.verify(self.auth.signer.decrypt(row["totp_secret"]), code, row["totp_last_step"])
        if step is not None:
            conn.execute("UPDATE users SET totp_last_step = ? WHERE id = ?", (step, user_id))
            return True
        used = conn.execute(
            "UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL",
            (utc_now(), user_id, totp.hash_recovery_code(code)),
        ).rowcount
        return bool(used)

    def finish_two_factor_login(self, body: TwoFactorLogin, request: Request, response: Response) -> dict:
        claims = self.auth.signer.read_claims(body.challenge)
        user_id = claims.get("2fa") if claims else None
        if not isinstance(user_id, int):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That login expired. Enter your password again.")
        key = f"user:{user_id}"
        if wait := self.code_attempts.retry_after(key):
            raise HTTPException(429, "Too many wrong codes. Try again later.", headers={"Retry-After": str(wait)})
        with self.db.connect() as conn:
            if not self._check_code(conn, user_id, body.code):
                self.code_attempts.hit(key)
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That code isn't right. Try the newest one.")
            row = conn.execute(
                "SELECT id, username, is_admin, suspended_at FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            if row is None or row["suspended_at"]:
                raise HTTPException(status.HTTP_403_FORBIDDEN, "This account can't log in.")
            self.code_attempts.reset(key)
            return self._start_session(conn, self._user(row), request, response)

    def two_factor_status(self, user: CurrentUser) -> dict:
        with self.db.read() as conn:
            enabled = conn.execute("SELECT totp_enabled_at FROM users WHERE id = ?", (user.id,)).fetchone()["totp_enabled_at"]
            left = conn.execute(
                "SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL", (user.id,)
            ).fetchone()["n"]
        return {"enabled": bool(enabled), "enabled_at": enabled, "recovery_codes_left": left if enabled else 0}

    def start_two_factor_setup(self, user: CurrentUser) -> dict:
        secret = totp.new_secret()
        with self.db.connect() as conn:
            conn.execute("UPDATE users SET totp_pending = ? WHERE id = ?", (self.auth.signer.encrypt(secret), user.id))
        return {"secret": secret, "otpauth_uri": totp.provisioning_uri(secret, user.username)}

    def _new_recovery_codes(self, conn, user_id: int) -> list[str]:
        codes = totp.new_recovery_codes(RECOVERY_CODE_COUNT)
        conn.execute("DELETE FROM recovery_codes WHERE user_id = ?", (user_id,))
        conn.executemany(
            "INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)",
            [(user_id, totp.hash_recovery_code(c)) for c in codes],
        )
        return codes

    def enable_two_factor(self, user: CurrentUser, code: str) -> dict:
        """Turn it on once the app shows a matching code, so nobody locks themselves out with a typo."""
        with self.db.connect() as conn:
            pending = conn.execute("SELECT totp_pending FROM users WHERE id = ?", (user.id,)).fetchone()["totp_pending"]
            if not pending:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Start the setup first")
            step = totp.verify(self.auth.signer.decrypt(pending), code)
            if step is None:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code isn't right. Check the app and try again.")
            conn.execute(
                "UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled_at = ?, totp_last_step = ? "
                "WHERE id = ?",
                (utc_now(), step, user.id),
            )
            return {"recovery_codes": self._new_recovery_codes(conn, user.id)}

    def disable_two_factor(self, user: CurrentUser, body: TwoFactorDisable) -> None:
        with self.db.connect() as conn:
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user.id,)).fetchone()
            if not verify_password(body.password, row["password_hash"]) or not self._check_code(conn, user.id, body.code):
                raise HTTPException(status.HTTP_403_FORBIDDEN, "Password or code is incorrect")
            conn.execute(
                "UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_enabled_at = NULL, totp_last_step = NULL "
                "WHERE id = ?",
                (user.id,),
            )
            conn.execute("DELETE FROM recovery_codes WHERE user_id = ?", (user.id,))

    def replace_recovery_codes(self, user: CurrentUser, code: str) -> dict:
        with self.db.connect() as conn:
            if not self._check_code(conn, user.id, code):
                raise HTTPException(status.HTTP_403_FORBIDDEN, "That code isn't right")
            return {"recovery_codes": self._new_recovery_codes(conn, user.id)}

    # ---- called directly by the Email service (password reset) --------------------------

    def check_new_password(self, username: str, password: str) -> None:
        self._check_new_password(username, password)

    @staticmethod
    def set_password(conn, user_id: int, password: str) -> None:
        """New password, and every session ends (a reset usually means someone else might be in)."""
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(password), user_id))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    def _check_new_password(self, username: str, password: str) -> None:
        if password.lower() == username.lower():
            raise HTTPException(422, "Password can't be the same as your username")
        if self.breaches.times_leaked(password):
            raise HTTPException(
                422,
                "This password has appeared in a data breach, so attackers try it first. Please choose a different one.",
            )

    def change_password(self, user: CurrentUser, change: PasswordChange, request: Request, response: Response) -> dict:
        """Needs the current password. Ends every other session, so a stolen login stops working."""
        with self.db.read() as conn:
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user.id,)).fetchone()
        if not verify_password(change.current_password, row["password_hash"]):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Current password is incorrect")
        self._check_new_password(user.username, change.new_password)
        with self.db.connect() as conn:
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(change.new_password), user.id))
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user.id,))
            return self._start_session(conn, user, request, response)  # this device stays logged in

    # A session's public id: the start of its hash. Enough to tell sessions apart and end one, but it
    # can't be turned back into a login token.
    SESSION_ID_LENGTH = 16

    def list_sessions(self, user: CurrentUser, request: Request) -> list[dict]:
        token, _ = session_token(request)
        current = self.auth.signer.session_id(token) if token else None
        current_hash = hash_session_id(current) if current else ""
        with self.db.read() as conn:
            rows = conn.execute(
                "SELECT id_hash, device, created_at, last_seen_at FROM sessions "
                "WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC, created_at DESC",
                (user.id, time.time()),
            ).fetchall()
        return [
            {
                "id": r["id_hash"][: self.SESSION_ID_LENGTH],
                "device": r["device"] or "Unknown device",
                "created_at": r["created_at"],
                "last_seen_at": r["last_seen_at"] or r["created_at"],
                "current": r["id_hash"] == current_hash,
            }
            for r in rows
        ]

    def end_session(self, user: CurrentUser, public_id: str) -> None:
        if len(public_id) != self.SESSION_ID_LENGTH or not public_id.isalnum():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
        with self.db.connect() as conn:
            ended = conn.execute(
                "DELETE FROM sessions WHERE user_id = ? AND substr(id_hash, 1, ?) = ?",
                (user.id, self.SESSION_ID_LENGTH, public_id),
            ).rowcount
        if not ended:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")

    def end_sessions(self, request: Request, response: Response, everywhere: bool) -> None:
        token, _ = session_token(request)
        session_id = self.auth.signer.session_id(token) if token else None
        if session_id:
            with self.db.connect() as conn:
                if everywhere:
                    conn.execute(
                        "DELETE FROM sessions WHERE user_id = (SELECT user_id FROM sessions WHERE id_hash = ?)",
                        (hash_session_id(session_id),),
                    )
                else:
                    conn.execute("DELETE FROM sessions WHERE id_hash = ?", (hash_session_id(session_id),))
        self._clear_cookie(response)

    def routes(self) -> APIRouter:
        api = APIRouter(prefix="/api/auth", tags=["auth"])

        @api.post("/register", status_code=status.HTTP_201_CREATED)
        def register(creds: Credentials, request: Request, response: Response):
            return self.register(creds.username, creds.password, request, response, creds.accept_terms)

        @api.post("/login")
        def login(creds: LoginRequest, request: Request, response: Response):
            return self.login(creds.username, creds.password, request, response)

        @api.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
        def logout(request: Request, response: Response, _: CurrentUser | None = Depends(self.auth.optional)):
            """End this session. The token stops working right away, even if someone copied it."""
            self.end_sessions(request, response, everywhere=False)

        @api.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
        def logout_everywhere(request: Request, response: Response, _: CurrentUser = Depends(self.auth.required)):
            """End every session for this account, on all devices."""
            self.end_sessions(request, response, everywhere=True)

        @api.post("/login/2fa")
        def login_two_factor(body: TwoFactorLogin, request: Request, response: Response):
            """Second step of logging in when two-factor is on: the challenge from /login plus a code."""
            return self.finish_two_factor_login(body, request, response)

        @api.get("/2fa")
        def two_factor(user: CurrentUser = Depends(self.auth.required)):
            return self.two_factor_status(user)

        @api.post("/2fa/setup")
        def two_factor_setup(user: CurrentUser = Depends(self.auth.required)):
            """A new authenticator secret (shown as a QR code). Not active until confirmed with a code."""
            return self.start_two_factor_setup(user)

        @api.post("/2fa/enable")
        def two_factor_enable(body: TwoFactorCode, user: CurrentUser = Depends(self.auth.required)):
            return self.enable_two_factor(user, body.code)

        @api.post("/2fa/disable", status_code=status.HTTP_204_NO_CONTENT)
        def two_factor_disable(body: TwoFactorDisable, user: CurrentUser = Depends(self.auth.required)):
            self.disable_two_factor(user, body)

        @api.post("/2fa/recovery-codes")
        def two_factor_recovery_codes(body: TwoFactorCode, user: CurrentUser = Depends(self.auth.required)):
            """New recovery codes; the old ones stop working."""
            return self.replace_recovery_codes(user, body.code)

        @api.get("/sessions")
        def sessions(request: Request, user: CurrentUser = Depends(self.auth.required)):
            """Where you're logged in: each device, when it logged in and when it was last active."""
            return self.list_sessions(user, request)

        @api.delete("/sessions/{public_id}", status_code=status.HTTP_204_NO_CONTENT)
        def end_session(public_id: str, user: CurrentUser = Depends(self.auth.required)):
            self.end_session(user, public_id)

        password_limit = self.auth.limited(10, 3600, "Too many password changes. Try again later.")

        @api.put("/password")
        def change_password(
            change: PasswordChange, request: Request, response: Response, user: CurrentUser = Depends(password_limit)
        ):
            return self.change_password(user, change, request, response)

        @api.get("/session")
        def session(user: CurrentUser | None = Depends(self.auth.optional)):
            """Who's logged in, or null. The web app calls this on every page load; unlike /me it doesn't
            answer 401 for visitors, which browsers would print as an error in the console."""
            return {"user": self._public(user) if user else None}

        @api.get("/me")
        def me(user: CurrentUser = Depends(self.auth.required)):
            return self._public(user)

        return api
