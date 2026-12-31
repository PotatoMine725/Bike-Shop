"""Request-level dependencies. Tokens are read exactly as the auth module issues and checks
them (same key and algorithm, revoked ids rejected); the admin role is read from `user_roles`
because it is not a token claim."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from app.core.security import TOKEN_ERRORS, read_access_token
from app.modules.auth.repository import InvalidatedTokenRepository, UserRepository

from .errors import ApiError

ADMIN_ROLE = "admin"


@dataclass
class Principal:
    user_id: str | None  # users.id: a UUID string
    ip: str

    @property
    def key(self) -> str:
        """Rate-limit identity: the account when logged in, else the client IP."""
        return f"user:{self.user_id}" if self.user_id is not None else f"ip:{self.ip}"


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded.strip():
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def get_principal(request: Request) -> Principal:
    """The logged-in user, or a guest for a missing, invalid, expired or revoked token."""
    ip = client_ip(request)
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return Principal(user_id=None, ip=ip)
    try:
        claims = read_access_token(token.strip())
    except TOKEN_ERRORS:
        return Principal(user_id=None, ip=ip)
    async with request.app.state.session_factory() as session:
        if await InvalidatedTokenRepository(session).contains(claims.token_id):
            return Principal(user_id=None, ip=ip)
        user = await UserRepository(session).get_by_id(claims.subject)
        if user is not None and not user.is_active:
            return Principal(user_id=None, ip=ip)
    return Principal(user_id=claims.subject, ip=ip)


async def require_admin(
    request: Request, principal: Annotated[Principal, Depends(get_principal)]
) -> Principal:
    """401 without a valid token, 403 unless the user holds the `admin` role in `user_roles`."""
    if principal.user_id is None:
        raise ApiError(401, "unauthorized", "Cần đăng nhập.")
    async with request.app.state.session_factory() as session:
        is_admin = await UserRepository(session).has_role(principal.user_id, ADMIN_ROLE)
    if not is_admin:
        raise ApiError(403, "forbidden", "Chỉ quản trị viên được thực hiện thao tác này.")
    return principal
