"""The warning at start-up when paying customers would be sent back to localhost (#158)."""

import logging

import pytest

from app.core.config import Settings
from app.main import app, lifespan
from app.modules.payments.startup import warn_if_frontend_is_local

KEY = "sk_test_secret_value"


def _warnings(caplog, **settings) -> list[logging.LogRecord]:
    with caplog.at_level(logging.WARNING):
        warn_if_frontend_is_local(Settings(**settings))
    return [r for r in caplog.records if r.levelno == logging.WARNING]


@pytest.mark.parametrize(
    "url", ["http://localhost:5173", "http://127.0.0.1:5173", "http://[::1]:5173"]
)
def test_warns_when_frontend_is_local(caplog, url):
    [record] = _warnings(caplog, stripe_secret_key=KEY, frontend_url=url)

    assert "FRONTEND_URL" in record.getMessage()
    assert KEY not in caplog.text


@pytest.mark.parametrize(
    "key, url",
    [
        ("", "http://localhost:5173"),
        (KEY, "https://shop.example.com"),
        (KEY, "https://localhost.example.com"),
    ],
)
def test_silent_otherwise(caplog, key, url):
    assert _warnings(caplog, stripe_secret_key=key, frontend_url=url) == []


async def test_app_startup_checks_the_frontend_url(monkeypatch):
    class Checked(Exception):
        pass

    def check(settings):
        raise Checked

    monkeypatch.setattr("app.main.warn_if_frontend_is_local", check)

    with pytest.raises(Checked):
        async with lifespan(app):
            pass
