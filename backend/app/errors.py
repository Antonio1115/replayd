"""Error tracking.

With SENTRY_DSN set, server errors are sent to Sentry (https://sentry.io, free tier) with the request path
and stack trace. No personal data is sent: no cookies, request bodies, IP addresses or usernames.
The web app reports crashes to POST /api/client-errors, which logs them (and passes them to Sentry).
"""

import logging

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app import config
from app.security import RateLimiter, client_ip

log = logging.getLogger("replayd.errors")


def init_error_tracking() -> bool:
    if not config.SENTRY_DSN:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=config.SENTRY_DSN,
        environment=config.ENVIRONMENT,
        send_default_pii=False,  # no cookies, IPs or user details
        max_request_body_size="never",  # request bodies can hold passwords
        traces_sample_rate=0.0,  # errors only
    )
    return True


class ClientError(BaseModel):
    message: str = Field(max_length=500)
    stack: str = Field(default="", max_length=4000)
    path: str = Field(default="", max_length=300)


def client_error_routes() -> APIRouter:
    api = APIRouter(tags=["errors"])
    limiter = RateLimiter(10, 3600)

    @api.post("/api/client-errors", status_code=204)
    def report(error: ClientError, request: Request):
        """A crash in the web app. Logged (and sent to Sentry if it's set up); a few per visitor per hour."""
        if limiter.retry_after(client_ip(request)):
            return
        limiter.hit(client_ip(request))
        log.error("Web app error on %s: %s\n%s", error.path, error.message, error.stack)
        if config.SENTRY_DSN:
            import sentry_sdk

            with sentry_sdk.new_scope() as scope:
                scope.set_tag("source", "web app")
                scope.set_context("page", {"path": error.path, "stack": error.stack})
                sentry_sdk.capture_message(f"Web app: {error.message}", level="error")

    return api
