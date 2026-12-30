"""Sends one mail through Mailtrap's SMTP servers. Knows nothing about orders, so other mails
(password reset) can use it."""

import smtplib
import ssl
from dataclasses import dataclass, field
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

from app.core.config import Settings

SENDER_NAME = "Bike Shop"
PORT = 2525  # some VPS providers block 25, 465 and 587
TIMEOUT_S = 10
_SANDBOX_HOST = "sandbox.smtp.mailtrap.io"
_SENDING_HOST = "live.smtp.mailtrap.io"
_SANDBOX_SENDER = "no-reply@example.com"


@dataclass(frozen=True)
class Email:
    to: str = field(repr=False)
    subject: str
    html: str = field(repr=False)
    text: str = field(repr=False)


class EmailError(Exception):
    """A mail that was not sent. Holds only what is safe to log: never the server's reply,
    which can contain the address."""

    def __init__(self, kind: str, code: int | None = None, retryable: bool = False) -> None:
        # All three go to Exception, so that Celery can pickle the error.
        super().__init__(kind, code, retryable)
        self.kind = kind
        self.code = code
        self.retryable = retryable


def _reply(e: smtplib.SMTPException) -> tuple[int | None, bytes]:
    """The server's code and text, if it answered."""
    if isinstance(e, smtplib.SMTPRecipientsRefused):
        return next(iter(e.recipients.values()), (None, b""))
    text = getattr(e, "smtp_error", b"")
    if isinstance(text, str):
        text = text.encode(errors="replace")
    return getattr(e, "smtp_code", None), text


def _to_email_error(e: Exception) -> EmailError:
    kind = type(e).__name__
    # First: SMTPException is a subclass of OSError.
    if isinstance(e, smtplib.SMTPException):
        code, text = _reply(e)
        if code is None:
            return EmailError(kind, retryable=isinstance(e, smtplib.SMTPServerDisconnected))
        # Mailtrap answers 5xx to "too many emails per second" and "Too many connections".
        return EmailError(kind, code, retryable=code < 500 or b"too many" in text.lower())
    return EmailError(kind, retryable=isinstance(e, OSError))


def _goodbye(smtp: smtplib.SMTP) -> None:
    """Never raises: after the server has accepted a mail, an error would send it again."""
    try:
        smtp.quit()
    except OSError:
        smtp.close()


class EmailService:
    def __init__(self, host: str, username: str, password: str, sender: str) -> None:
        self.host = host
        self.username = username
        self.password = password
        self.sender = sender

    def send(self, email: Email) -> None:
        """Blocking. Raises `EmailError` only."""
        try:
            message = self._message(email)
        except Exception as e:
            # Any error: the standard library raises AttributeError for some bad addresses.
            raise EmailError(type(e).__name__) from None
        try:
            smtp = smtplib.SMTP(self.host, PORT, timeout=TIMEOUT_S)
            try:
                smtp.starttls(context=ssl.create_default_context())
                smtp.login(self.username, self.password)
                # The recipient is given apart from the header: one address, never a list.
                smtp.send_message(message, to_addrs=[email.to])
            finally:
                _goodbye(smtp)
        except (OSError, ValueError) as e:
            # `from None`: the original error can name the customer's address.
            raise _to_email_error(e) from None

    def _message(self, email: Email) -> EmailMessage:
        message = EmailMessage()
        message["Subject"] = email.subject
        message["From"] = Address(SENDER_NAME, addr_spec=self.sender)
        message["To"] = Address(addr_spec=email.to)
        message["Date"] = formatdate()
        message["Message-ID"] = make_msgid(domain=self.sender.rpartition("@")[2])
        message.set_content(email.text)
        message.add_alternative(email.html, subtype="html")
        return message


def get_email_service(settings: Settings) -> EmailService | None:
    """None when the variables the mode needs are not set."""
    sender = settings.mailtrap_sender
    if settings.mailtrap_mode == "sandbox":
        host, sender = _SANDBOX_HOST, sender or _SANDBOX_SENDER
        username, password = settings.mailtrap_username, settings.mailtrap_password
    elif settings.mailtrap_mode == "sending":
        host, username, password = _SENDING_HOST, "api", settings.mailtrap_api_token
    else:
        return None
    if not (username and password and sender):
        return None
    return EmailService(host, username, password, sender)
