"""What a mail builder hands to the worker."""

from dataclasses import dataclass

from app.modules.notifications.email_service import Email


@dataclass(frozen=True)
class Mail:
    key: str  # one per mail a customer may get: the same key is not sent twice
    email: Email
