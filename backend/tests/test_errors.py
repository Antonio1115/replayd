"""Crash reports from the web app."""

import logging

from tests.test_request_flow import client  # noqa: F401


def test_web_app_errors_are_logged_and_limited(client, caplog):
    caplog.set_level(logging.ERROR, logger="replayd.errors")
    body = {"message": "TypeError: x is undefined", "stack": "at ProfilePage", "path": "/u/alice"}
    assert client.post("/api/client-errors", json=body).status_code == 204
    assert "TypeError: x is undefined" in caplog.text and "/u/alice" in caplog.text

    for _ in range(15):
        client.post("/api/client-errors", json=body)
    assert caplog.text.count("TypeError: x is undefined") == 10  # a few per visitor per hour
