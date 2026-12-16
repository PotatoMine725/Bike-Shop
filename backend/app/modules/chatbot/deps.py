"""Request-level dependencies. `get_principal` is a seam: it reads the JWT directly until
TV1's auth module exists, then Task 24 swaps it for theirs."""

from dataclasses import dataclass

import jwt
from fastapi import Request

from app.core.config import get_settings


@dataclass
class Principal:
    user_id: int | None
    ip: str
    role: str | None = None

    @property
    def key(self) -> str:
        """Rate-limit identity: the account when logged in, else the client IP."""
        return f"user:{self.user_id}" if self.user_id is not None else f"ip:{self.ip}"


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded.strip():
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def get_principal(request: Request) -> Principal:
    ip = _client_ip(request)
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return Principal(user_id=None, ip=ip)
    try:
        claims = jwt.decode(token.strip(), get_settings().jwt_secret, algorithms=["HS256"])
        return Principal(user_id=int(claims["sub"]), ip=ip, role=claims.get("role"))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        return Principal(user_id=None, ip=ip)
