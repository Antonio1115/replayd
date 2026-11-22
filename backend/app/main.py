import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.db import open_database
from app.migrations import migrate
from app.monitor import install_monitor
from app.email import ConsoleMailer, ResendMailer
from app.errors import client_error_routes, init_error_tracking
from app.passwords import BreachChecker
from app.push import PushSender
from app.security import AuthGuard, TokenSigner
from app.services.account_service import AccountService
from app.services.activity_service import ActivityService
from app.services.auth_service import AuthService
from app.services.block_service import BlockService
from app.services.catalog_service import CatalogService
from app.services.email_service import EmailService
from app.services.feed_service import FeedService
from app.services.friend_service import FriendService
from app.services.lastfm_client import LastfmClient
from app.services.lastfm_service import LastfmService
from app.services.library_service import LibraryService
from app.services.moderation_service import ModerationService
from app.services.notification_service import NotificationService
from app.services.itunes_client import ITunesClient
from app.services.profile_service import ProfileService
from app.services.review_service import ReviewService


def _mount_frontend(app: FastAPI, dist: Path) -> None:
    index = dist / "index.html"
    if not index.exists():
        return
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")
    dist_root = dist.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(404, "Not found")
        candidate = (dist / full_path).resolve()
        if full_path and candidate.is_file() and dist_root in candidate.parents:
            return FileResponse(candidate)
        # The page itself is checked for a new version on every visit; the files it loads are cached.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


# Browsers enforce these on every page: no framing by other sites (clickjacking), no guessing content
# types, no sending full URLs to other sites, and only loading scripts from Replayd itself. Images and
# audio previews come from Apple (and Last.fm), which is why img-src and media-src allow https:.
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; "
        "media-src https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
        "base-uri 'self'; form-action 'self'"
    ),
}


def install_security_headers(app: FastAPI) -> None:
    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            # FastAPI's interactive /docs page loads its scripts from a CDN, so it keeps its own policy.
            if name == "Content-Security-Policy" and request.url.path.startswith(("/docs", "/redoc")):
                continue
            response.headers.setdefault(name, value)
        # Built files have a content hash in their name (index-3fa2b1.js), so a new build gets new names
        # and browsers can keep these forever.
        if request.url.path.startswith("/assets/") and response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        if request.url.scheme == "https":  # tell browsers to always use HTTPS for this site
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response


def create_app(
    db_path: str | Path | None = None,  # a SQLite path or a postgresql:// URL
    secret: str | None = None,
    itunes: ITunesClient | None = None,
    preload_charts: bool | None = None,
    lastfm: LastfmClient | None = None,
    admin: tuple[str, str] | None = None,
    breaches: BreachChecker | None = None,
    mailer=None,
    push: PushSender | None = None,
) -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if init_error_tracking():
        logging.getLogger("replayd").info("Error tracking: Sentry")

    if db_path is None:
        config.check_production(config.DATABASE_URL)
    db = open_database(db_path or config.DATABASE_URL or config.DB_PATH)
    logging.getLogger("replayd").info("Database: %s", db.describe())
    auth = AuthGuard(TokenSigner(secret or config.load_secret()), db)
    if admin is None and config.ADMIN_USERNAME and config.ADMIN_PASSWORD:
        admin = (config.ADMIN_USERNAME, config.ADMIN_PASSWORD)
    itunes = itunes or ITunesClient()

    # Services are wired to each other directly. ReviewService, for example,
    # holds references to CatalogService and ProfileService and calls them.
    catalog = CatalogService(
        db,
        auth,
        itunes=itunes,
        seed_path=config.SEED_CATALOG,
        preload_charts=config.PRELOAD_CHARTS if preload_charts is None else preload_charts,
    )
    activity = ActivityService(db, auth, catalog=catalog)
    lastfm = lastfm or LastfmClient(config.LASTFM_API_KEY, config.LASTFM_SHARED_SECRET)
    lastfm_service = LastfmService(db, auth, client=lastfm, signer=auth.signer)
    push = push or PushSender(enabled=config.PUSH_NOTIFICATIONS)
    notifications = NotificationService(db, auth, push=push)
    profiles = ProfileService(db, auth, activity=activity, notifications=notifications)
    activity.profiles = profiles  # each calls the other: Top 4 activity, and the listening-sharing switch
    breaches = breaches or BreachChecker(enabled=config.CHECK_LEAKED_PASSWORDS)
    accounts = AuthService(db, auth, profiles=profiles, admin=admin, breaches=breaches)
    friends = FriendService(db, auth, profiles=profiles, lastfm=lastfm_service, notifications=notifications)
    if mailer is None:
        mailer = ResendMailer(config.RESEND_API_KEY, config.EMAIL_FROM) if config.RESEND_API_KEY else ConsoleMailer(
            redact=config.IS_PRODUCTION)
        if config.IS_PRODUCTION and not mailer.delivers:
            logging.getLogger("replayd").warning("RESEND_API_KEY isn't set: emails (password resets) only go to the log")
    library = LibraryService(db, auth, catalog=catalog)
    reviews = ReviewService(db, auth, catalog=catalog, profiles=profiles, notifications=notifications, library=library)
    # Listed in table-dependency order: Postgres only creates a table once the tables it references
    # exist (users first, then catalog_items, then everything that points at them).
    services = [
        accounts,
        catalog,
        profiles,
        friends,
        activity,
        lastfm_service,
        reviews,
        FeedService(db, auth, profiles=profiles),
        AccountService(db, auth, catalog=catalog),
        ModerationService(db, auth, reviews=reviews, accounts=accounts, profiles=profiles, catalog=catalog),
        BlockService(db, auth, profiles=profiles, friends=friends),
        EmailService(db, auth, accounts=accounts, mailer=mailer),
        notifications,
        library,
    ]
    migrate(db, services)  # creates the tables on a new database, then applies any newer migrations
    for service in services:  # starting data, once every table exists
        service.seed()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        # Startup work such as fetching charts runs in the background so the server is usable right away.
        startup_tasks = [asyncio.create_task(service.on_startup()) for service in services]
        yield
        for task in startup_tasks:
            task.cancel()
        await asyncio.gather(*startup_tasks, return_exceptions=True)
        await itunes.close()
        await lastfm.close()
        breaches.close()
        await push.close()
        db.close()

    docs = config.SHOW_API_DOCS  # off in production unless REPLAYD_API_DOCS=1
    app = FastAPI(
        title="Replayd",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )

    for service in services:
        app.include_router(service.routes())
    app.include_router(client_error_routes())
    # Admin-only log of recent API requests (the Server Monitor page).
    app.state.request_log = install_monitor(app, auth)
    app.state.db = db
    app.state.notifications = notifications
    install_security_headers(app)
    app.add_middleware(GZipMiddleware, minimum_size=1000)  # JSON and built files, when the browser accepts it
    if config.CORS_ORIGINS:  # development: the Expo app in a browser; logins there use tokens, not cookies
        app.add_middleware(
            CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"],
        )

    @app.get("/api/health", tags=["health"])
    async def health():
        # Public, for the host's health checks, so it says nothing about the setup (like the database host).
        return {"status": "ok"}

    _mount_frontend(app, config.FRONTEND_DIST)
    return app
