import re
from dataclasses import dataclass

from google.auth.transport import requests
from google.oauth2 import id_token


class GoogleTokenError(Exception):
    pass


class GoogleLoginNotConfigured(Exception):
    pass


@dataclass(frozen=True)
class GoogleIdentity:
    subject: str
    email: str
    first_name: str | None
    last_name: str | None


def verify_google_id_token(token: str, client_id: str) -> GoogleIdentity:
    if not client_id:
        raise GoogleLoginNotConfigured

    try:
        claims = id_token.verify_oauth2_token(token, requests.Request(), client_id)
    except ValueError as exc:
        raise GoogleTokenError from exc

    issuer = claims.get("iss")
    subject = claims.get("sub")
    email = claims.get("email")
    if issuer not in {"accounts.google.com", "https://accounts.google.com"}:
        raise GoogleTokenError
    if not isinstance(subject, str) or not subject or len(subject) > 255:
        raise GoogleTokenError
    if (
        not isinstance(email, str)
        or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email.strip())
        or len(email) > 255
        or claims.get("email_verified") is not True
    ):
        raise GoogleTokenError

    first_name = claims.get("given_name")
    last_name = claims.get("family_name")
    return GoogleIdentity(
        subject=subject,
        email=email.strip().lower(),
        first_name=first_name[:255] if isinstance(first_name, str) else None,
        last_name=last_name[:255] if isinstance(last_name, str) else None,
    )
