import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def load_env_file(path: Path) -> None:
    """Read KEY=value lines from a .env file into the environment. Values already set (for example in
    the terminal) win. Blank lines and # comments are skipped, and surrounding quotes are removed."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip().removeprefix("export ").strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        os.environ.setdefault(key, value)


# Private settings such as API keys can live in backend/.env (git-ignored) instead of the terminal.
load_env_file(BASE_DIR / ".env")

# REPLAYD_ENV=production turns on the checks for a public server: a real secret and database are
# required, login cookies are always HTTPS-only, and the interactive API docs are off.
ENVIRONMENT = os.getenv("REPLAYD_ENV", "development").strip().lower()
IS_PRODUCTION = ENVIRONMENT == "production"
SHOW_API_DOCS = os.getenv("REPLAYD_API_DOCS", "0" if IS_PRODUCTION else "1").lower() in ("1", "true", "yes")

# Where the server listens. Locally only this computer can reach it; in a container use HOST=0.0.0.0.
HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8000"))
# Proxies trusted to report the visitor's real address and HTTPS (X-Forwarded-For / -Proto). Behind a
# hosting platform's load balancer, where the app can only be reached through it, use "*".
FORWARDED_ALLOW_IPS = os.getenv("FORWARDED_ALLOW_IPS", "127.0.0.1")
MIN_SECRET_LENGTH = 32

# Email (verification and password resets). Without RESEND_API_KEY, emails are written to the server log.
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
EMAIL_FROM = os.getenv("REPLAYD_EMAIL_FROM", "Replayd <onboarding@resend.dev>")
# The site's public address, for links in emails and the Last.fm callback (e.g. https://replayd.app).
# Required in production: links are never built from the request's Host header, which a visitor controls.
PUBLIC_URL = os.getenv("REPLAYD_PUBLIC_URL", "").rstrip("/")

# Development only: web origins allowed to call the API from another port, e.g. the Expo app running in a
# browser (http://localhost:8081). The phone apps themselves don't need this.
CORS_ORIGINS = [o.strip() for o in os.getenv("REPLAYD_CORS_ORIGINS", "").split(",") if o.strip()]

# Push notifications to the mobile app (through Expo's push service). On by default.
PUSH_NOTIFICATIONS = os.getenv("REPLAYD_PUSH_NOTIFICATIONS", "1").lower() not in ("0", "false", "no")

# Error tracking (optional): a Sentry project's DSN. Errors only, no personal data.
SENTRY_DSN = os.getenv("SENTRY_DSN", "")

# Refuse new passwords that appear in known data breaches (only a 5-character hash prefix is sent).
CHECK_LEAKED_PASSWORDS = os.getenv("REPLAYD_CHECK_LEAKED_PASSWORDS", "1").lower() not in ("0", "false", "no")

DB_PATH = Path(os.getenv("REPLAYD_DB", BASE_DIR / "replayd_cs.db"))
# A postgresql:// URL (for example from Neon) switches the server to Postgres. Without it, the server
# uses the SQLite file above, which is handy for local development.
DATABASE_URL = os.getenv("DATABASE_URL", "")
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
ITUNES_BASE_URL = "https://itunes.apple.com"
CHARTS_BASE_URL = "https://rss.marketingtools.apple.com/api/v2/us/music/most-played"
SEED_CATALOG = BASE_DIR / "app" / "data" / "seed_catalog.json"

# Optional: link Last.fm accounts to show what friends are listening to (including on Spotify, if they
# scrobble it to Last.fm). Create a free API account at https://www.last.fm/api/account/create.
LASTFM_API_KEY = os.getenv("LASTFM_API_KEY", "")
LASTFM_SHARED_SECRET = os.getenv("LASTFM_SHARED_SECRET", "")
LASTFM_API_URL = "https://ws.audioscrobbler.com/2.0/"

# Optional admin account, created (or made an admin) on startup. There is no built-in admin with a
# default password; set these in backend/.env or on the host, or use `python -m app.manage make-admin`.
ADMIN_USERNAME = os.getenv("REPLAYD_ADMIN_USERNAME", "")
ADMIN_PASSWORD = os.getenv("REPLAYD_ADMIN_PASSWORD", "")

# Fetch Apple's current top charts on startup (the bundled seed list always loads).
PRELOAD_CHARTS = os.getenv("REPLAYD_PRELOAD_CHARTS", "1") not in ("0", "false", "no")


class ConfigError(RuntimeError):
    """A setting that a production server must have is missing or unsafe."""


def check_production(database_url: str) -> None:
    """Refuse to start a production server that would lose its data."""
    if not IS_PRODUCTION:
        return
    if not database_url.startswith(("postgresql://", "postgres://")):
        raise ConfigError("REPLAYD_ENV=production needs DATABASE_URL set to a PostgreSQL database "
                          "(a SQLite file in a container is lost on every deploy).")
    if not PUBLIC_URL.startswith("https://"):
        raise ConfigError("REPLAYD_ENV=production needs REPLAYD_PUBLIC_URL set to the site's https:// address "
                          "(links in emails are built from it).")


def site_url(request) -> str:
    """The site's address for links that leave the site (emails, Last.fm). Uses REPLAYD_PUBLIC_URL; only
    on a development server does it fall back to the address the request came in on."""
    if PUBLIC_URL:
        return PUBLIC_URL
    if IS_PRODUCTION:  # check_production stops this at startup; never trust the Host header here
        raise ConfigError("REPLAYD_PUBLIC_URL is not set")
    return str(request.base_url).rstrip("/")


def load_secret() -> str:
    env_secret = os.getenv("REPLAYD_SECRET")
    if IS_PRODUCTION and len(env_secret or "") < MIN_SECRET_LENGTH:
        # A generated secret would be written into the container and lost on the next deploy, logging
        # everyone out; several instances would each make their own and reject each other's logins.
        raise ConfigError(
            f"REPLAYD_ENV=production needs REPLAYD_SECRET set to at least {MIN_SECRET_LENGTH} random characters "
            "(for example: python -c \"import secrets; print(secrets.token_hex(32))\")."
        )
    if env_secret:
        return env_secret
    secret_file = BASE_DIR / ".replayd_secret"
    if secret_file.exists():
        return secret_file.read_text().strip()
    secret = secrets.token_hex(32)
    secret_file.write_text(secret)
    return secret
