"""Fixtures for every test."""

import smtplib

import pytest


@pytest.fixture(autouse=True)
def no_real_mail(monkeypatch):
    """Tests never open an SMTP connection, even when `.env` holds real Mailtrap credentials."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("tests must not open an SMTP connection")

    monkeypatch.setattr(smtplib.SMTP, "connect", refuse)


@pytest.fixture(autouse=True)
def fresh_registration_limiter(monkeypatch):
    """The lifespan does not run under httpx, and every test needs its own registration counts."""
    from app.core.config import Settings
    from app.main import app
    from app.modules.auth.ratelimit import RegistrationLimiter
    from app.modules.chatbot.ratelimit import RateLimiter

    settings = Settings(_env_file=None)
    limiter = RegistrationLimiter(
        RateLimiter(None, per_min=20, per_hour=60, sessions_per_hour=10),
        per_ip_hour=settings.register_rate_per_hour,
        per_email_day=settings.register_email_per_day,
        mails_per_day=settings.verification_mail_per_day,
    )
    monkeypatch.setattr(app.state, "registration_limiter", limiter, raising=False)
