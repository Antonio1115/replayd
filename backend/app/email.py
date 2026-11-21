"""Sending email (verification links and password resets).

With RESEND_API_KEY set, mail goes out through Resend (https://resend.com, free tier: 3,000 emails a month).
Without it, emails are written to the server log instead, which is handy locally: the link is right there.
"""

import logging
import re
from dataclasses import dataclass

import httpx

log = logging.getLogger("replayd.email")


@dataclass
class Email:
    to: str
    subject: str
    text: str


class ConsoleMailer:
    """Logs emails instead of sending them. Keeps them in `sent` too (the tests read it)."""

    delivers = False

    def __init__(self, redact: bool = False):
        self.sent: list[Email] = []
        self.redact = redact  # production: logs aren't a safe place for working reset links

    def send(self, email: Email) -> None:
        self.sent.append(email)
        text = re.sub(r"token=[\w-]+", "token=[hidden]", email.text) if self.redact else email.text
        log.warning("Email not sent (no RESEND_API_KEY). To: %s | %s\n%s", email.to, email.subject, text)


class ResendMailer:
    delivers = True

    def __init__(self, api_key: str, sender: str, timeout: float = 8.0):
        self.sender = sender
        self._client = httpx.Client(
            base_url="https://api.resend.com", timeout=timeout, headers={"Authorization": f"Bearer {api_key}"}
        )

    def send(self, email: Email) -> None:
        try:
            response = self._client.post(
                "/emails", json={"from": self.sender, "to": [email.to], "subject": email.subject, "text": email.text}
            )
            response.raise_for_status()
        except httpx.HTTPError as error:
            # Don't fail the request (or reveal anything) because mail is down; it's in the log for follow-up.
            log.error("Couldn't send email to %s (%s): %s", email.to, email.subject, error)
