"""Fixtures for every test."""

import smtplib

import pytest


@pytest.fixture(autouse=True)
def no_real_mail(monkeypatch):
    """Tests never open an SMTP connection, even when `.env` holds real Mailtrap credentials."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("tests must not open an SMTP connection")

    monkeypatch.setattr(smtplib.SMTP, "connect", refuse)
