"""Sending push notifications to the mobile app through Expo's push service.

The app registers an Expo push token per device (`ExponentPushToken[...]`). Expo forwards messages to
Apple (APNs) and Google (FCM), so the server needs no Apple or Google keys of its own; those are set up
once in the Expo project when building the app. Docs: https://docs.expo.dev/push-notifications/sending-notifications/
"""

import logging
import re

import httpx

log = logging.getLogger("replayd.push")

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
TOKEN_PATTERN = re.compile(r"^(Exponent|Expo)PushToken\[[A-Za-z0-9_\-]{10,200}\]$")
BATCH = 100  # Expo accepts up to 100 messages per request


class PushSender:
    def __init__(self, enabled: bool = True, transport: httpx.AsyncBaseTransport | None = None, timeout: float = 10.0):
        self.enabled = enabled
        self._options = {"timeout": timeout, "transport": transport}
        self._client: httpx.AsyncClient | None = None

    async def send(self, messages: list[dict]) -> list[str]:
        """Send messages ({"to", "title", "body", "data"}). Returns the tokens Expo says are no longer valid
        (the app was uninstalled or notifications were turned off), so the caller can forget them."""
        if not self.enabled or not messages:
            return []
        if self._client is None:
            self._client = httpx.AsyncClient(**self._options)
        dead: list[str] = []
        for start in range(0, len(messages), BATCH):
            batch = messages[start : start + BATCH]
            try:
                response = await self._client.post(EXPO_PUSH_URL, json=batch, headers={"Accept": "application/json"})
                response.raise_for_status()
                tickets = response.json().get("data", [])
            except (httpx.HTTPError, ValueError) as error:
                log.warning("Push notifications not sent: %s", error)
                continue
            for message, ticket in zip(batch, tickets):
                if ticket.get("status") == "error" and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                    dead.append(message["to"])
        return dead

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
