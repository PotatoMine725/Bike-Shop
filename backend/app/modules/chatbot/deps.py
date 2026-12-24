"""Request-level dependencies. `get_principal` is a seam: it reads the JWT directly until
TV1's auth module exists, then Task 24 swaps it for theirs."""

from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Request

from app.core.config import get_settings

from .errors import ApiError


@dataclass
class Principal:
    user_id: str | None  # users.id: a UUID string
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


def _subject(claims: dict) -> str:
    sub = claims["sub"]
    if not isinstance(sub, str) or not sub:
        raise ValueError("token subject must be a non-empty string")
    return sub


async def get_principal(request: Request) -> Principal:
    ip = _client_ip(request)
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return Principal(user_id=None, ip=ip)
    try:
        claims = jwt.decode(token.strip(), get_settings().jwt_secret, algorithms=["HS256"])
        return Principal(user_id=_subject(claims), ip=ip, role=claims.get("role"))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        return Principal(user_id=None, ip=ip)


async def require_admin(principal: Annotated[Principal, Depends(get_principal)]) -> Principal:
    """401 without a valid token, 403 for a non-admin. Seam: replaced by TV1's guard later."""
    if principal.user_id is None:
        raise ApiError(401, "unauthorized", "Cần đăng nhập.")
    if principal.role != "admin":
        raise ApiError(403, "forbidden", "Chỉ quản trị viên được thực hiện thao tác này.")
    return principal
