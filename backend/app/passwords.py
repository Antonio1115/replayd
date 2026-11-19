"""Checking new passwords against known data breaches (Have I Been Pwned's Pwned Passwords).

Uses k-anonymity: only the first 5 characters of the password's SHA-1 hash are sent, and the service
answers with every leaked hash that starts with them (padded with fake entries, so even the size of the
answer reveals nothing). The match is done here, so neither the password nor its full hash ever leaves
the server. If the service can't be reached the check is skipped rather than blocking sign-ups.
"""

import hashlib
import logging

import httpx

log = logging.getLogger("replayd.passwords")

PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/"


class BreachChecker:
    def __init__(self, enabled: bool = True, timeout: float = 3.0, transport: httpx.BaseTransport | None = None):
        self.enabled = enabled
        self._options = {"timeout": timeout, "transport": transport, "headers": {"Add-Padding": "true"}}
        self._client: httpx.Client | None = None  # made on first use (setting up TLS isn't free)

    def times_leaked(self, password: str) -> int:
        """How many times this password appears in known breaches (0 if none, or if the check is off
        or the service couldn't be reached)."""
        if not self.enabled:
            return 0
        digest = hashlib.sha1(password.encode()).hexdigest().upper()
        prefix, suffix = digest[:5], digest[5:]
        if self._client is None:
            self._client = httpx.Client(**self._options)
        try:
            response = self._client.get(PWNED_RANGE_URL + prefix)
            response.raise_for_status()
        except httpx.HTTPError as error:
            log.warning("Breached-password check skipped: %s", error)
            return 0
        for line in response.text.splitlines():
            candidate, _, count = line.partition(":")
            if candidate.strip() == suffix:
                return int(count or 0)
        return 0

    def close(self) -> None:
        if self._client is not None:
            self._client.close()
