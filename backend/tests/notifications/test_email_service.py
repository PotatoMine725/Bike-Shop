"""EmailService against a fake SMTP class: nothing leaves the machine."""

import pickle
import smtplib
import ssl
import traceback

import pytest

from app.core.config import Settings
from app.modules.notifications.email_service import (
    Email,
    EmailError,
    EmailService,
    get_email_service,
)


class FakeSMTP:
    """Records the calls made on it; `error` is raised by `send_message`, `quit_error` by
    `quit`."""

    calls: list[tuple] = []
    error: Exception | None = None
    quit_error: Exception | None = None

    def __init__(self, host, port, timeout):
        self.calls.append(("connect", host, port, timeout))

    def quit(self):
        if self.quit_error is not None:
            raise self.quit_error

    def close(self):
        pass

    def starttls(self, *, context):
        self.calls.append(("starttls", context))

    def login(self, username, password):
        self.calls.append(("login", username, password))

    def send_message(self, message, *, to_addrs):
        self.calls.append(("send_message", message, to_addrs))
        if self.error is not None:
            raise self.error


@pytest.fixture
def smtp(monkeypatch) -> type[FakeSMTP]:
    FakeSMTP.calls = []
    FakeSMTP.error = None
    FakeSMTP.quit_error = None
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    return FakeSMTP


def _service() -> EmailService:
    return EmailService("smtp.test", "user", "secret", "no-reply@example.com")


def _email(to: str = "an@example.com") -> Email:
    return Email(to=to, subject="Đơn hàng BK1: đã giao", html="<p>Chào An</p>", text="Chào An")


def test_guard_blocks_real_smtp():
    with pytest.raises(AssertionError):
        _service().send(_email())


def test_sends_html_and_text(smtp):
    _service().send(_email())

    assert [c[0] for c in smtp.calls] == ["connect", "starttls", "login", "send_message"]
    connect, starttls, login, sent = smtp.calls
    assert connect[1:] == ("smtp.test", 2525, 10)
    assert starttls[1].verify_mode == ssl.CERT_REQUIRED
    assert login[1:] == ("user", "secret")
    message, to_addrs = sent[1:]
    assert to_addrs == ["an@example.com"]
    assert message.get_content_type() == "multipart/alternative"
    assert message["Subject"] == "Đơn hàng BK1: đã giao"
    assert message["Date"] and message["Message-ID"]
    assert message["From"] == "Bike Shop <no-reply@example.com>"
    assert message["To"] == "an@example.com"
    plain, html = message.iter_parts()
    assert plain.get_content().strip() == "Chào An"
    assert html.get_content().strip() == "<p>Chào An</p>"


@pytest.mark.parametrize(
    ("error", "retryable"),
    [
        (smtplib.SMTPDataError(550, b"5.7.0 Requested action: too many emails per second"), True),
        (smtplib.SMTPAuthenticationError(535, b"5.7.8 Too many connections per account"), True),
        (smtplib.SMTPAuthenticationError(535, b"5.7.0 Monthly messages limit reached"), False),
        (smtplib.SMTPAuthenticationError(535, b"bad credentials"), False),
        (smtplib.SMTPDataError(451, b"later"), True),
        (smtplib.SMTPRecipientsRefused({"an@example.com": (450, b"x")}), True),
        (smtplib.SMTPRecipientsRefused({"an@example.com": (550, b"x")}), False),
        (smtplib.SMTPNotSupportedError("x"), False),
        (smtplib.SMTPServerDisconnected("x"), True),
        (ConnectionRefusedError(), True),
        (TimeoutError(), True),
    ],
)
def test_error_table(smtp, error, retryable):
    smtp.error = error

    with pytest.raises(EmailError) as raised:
        _service().send(_email())

    assert raised.value.retryable is retryable
    assert raised.value.kind == type(error).__name__


@pytest.mark.parametrize(
    "to",
    [
        "a,b@example.com",
        "ấn@example.com",
        "<a@b.com>",
        "a@b.com\r\nBcc: x@y.z",
        "a@[.vn",  # passes checkout, and crashes the parser of the standard library
    ],
)
def test_bad_address_is_permanent(smtp, to):
    with pytest.raises(EmailError) as raised:
        _service().send(_email(to))

    assert raised.value.retryable is False
    assert "send_message" not in [c[0] for c in smtp.calls]


@pytest.mark.parametrize("error", [smtplib.SMTPResponseException(421, b"closing"), TimeoutError()])
def test_failed_goodbye_does_not_fail_a_sent_mail(smtp, error):
    """The server has accepted the mail: an error here would send it a second time."""
    smtp.quit_error = error

    _service().send(_email())


def test_error_hides_the_address(smtp):
    smtp.error = smtplib.SMTPRecipientsRefused({"an@example.com": (550, b"no an@example.com")})

    with pytest.raises(EmailError) as raised:
        _service().send(_email())

    error = raised.value
    shown = str(error) + repr(error) + "".join(traceback.format_exception(error))
    assert "an@example.com" not in shown
    assert "an@example.com" not in repr(_email())


def test_error_survives_pickle():
    error = pickle.loads(pickle.dumps(EmailError("X", 550, True)))

    assert (error.kind, error.code, error.retryable) == ("X", 550, True)


def _settings(**values) -> Settings:
    empty = dict.fromkeys(
        ("mailtrap_username", "mailtrap_password", "mailtrap_api_token", "mailtrap_sender"), ""
    )
    return Settings(_env_file=None, **{"mailtrap_mode": "sandbox", **empty, **values})


@pytest.mark.parametrize(
    ("values", "host", "username", "password", "sender"),
    [
        (
            {"mailtrap_username": "u", "mailtrap_password": "p"},
            "sandbox.smtp.mailtrap.io",
            "u",
            "p",
            "no-reply@example.com",
        ),
        (
            {
                "mailtrap_mode": "sending",
                "mailtrap_api_token": "t",
                "mailtrap_sender": "shop@bike.example",
            },
            "live.smtp.mailtrap.io",
            "api",
            "t",
            "shop@bike.example",
        ),
    ],
)
def test_service_for_each_mode(smtp, values, host, username, password, sender):
    get_email_service(_settings(**values)).send(_email())

    connect, _, login, sent = smtp.calls
    assert connect[1] == host
    assert login[1:] == (username, password)
    assert sent[1]["From"] == f"Bike Shop <{sender}>"


@pytest.mark.parametrize(
    "values",
    [
        {"mailtrap_username": "u"},
        {"mailtrap_password": "p"},
        {"mailtrap_mode": "sending", "mailtrap_sender": "shop@bike.example"},
        {"mailtrap_mode": "sending", "mailtrap_api_token": "t"},
        {"mailtrap_mode": "live", "mailtrap_username": "u", "mailtrap_password": "p"},
    ],
)
def test_not_configured_is_none(values):
    assert get_email_service(_settings(**values)) is None


def test_settings_repr_hides_secrets():
    shown = repr(_settings(mailtrap_password="pw-hidden", mailtrap_api_token="token-hidden"))

    assert "pw-hidden" not in shown and "token-hidden" not in shown
