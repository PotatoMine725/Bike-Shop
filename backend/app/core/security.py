import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from app.core.config import get_settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except (TypeError, ValueError):
        return False


def create_access_token(user_id: str, username: str) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "user_id": user_id,
        "username": username,
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    return jwt.encode(
        payload,
        settings.auth_secret(),
        algorithm=settings.jwt_algorithm,
    )


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    return jwt.decode(
        token,
        settings.auth_secret(),
        algorithms=[settings.jwt_algorithm],
    )


@dataclass(frozen=True)
class AccessTokenClaims:
    subject: str
    token_id: str
    expiry_time: datetime


# What `read_access_token` may raise for a token it cannot accept.
TOKEN_ERRORS = (jwt.PyJWTError, OverflowError, OSError, ValueError)


def read_access_token(token: str) -> AccessTokenClaims:
    """Decode an access token and require the claims the auth module always issues."""
    payload = decode_access_token(token)
    subject = payload.get("sub")
    token_id = payload.get("jti")
    expires_at = payload.get("exp")
    if (
        not isinstance(subject, str)
        or not subject
        or not isinstance(token_id, str)
        or not token_id
        or len(token_id) > 255
        or isinstance(expires_at, bool)
        or not isinstance(expires_at, int | float)
    ):
        raise jwt.InvalidTokenError("missing required claims")
    return AccessTokenClaims(
        subject=subject,
        token_id=token_id,
        expiry_time=datetime.fromtimestamp(expires_at, UTC),
    )
