"""Role checks for other modules' routers:

AdminId = Annotated[str, Depends(require_role(ADMIN_ROLE))]
"""

from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app.modules.auth.repository import UserRepository
from app.modules.auth.router import Session, bearer_scheme, get_verified_token
from app.modules.chatbot.errors import ApiError


def require_role(name: str) -> Callable[..., Awaitable[str]]:
    """Dependency returning `users.id`: 401 without a valid token, 403 unless the user holds the
    role `name`. The role is read from `user_roles` on every request; it is not a token claim."""

    async def dependency(
        session: Session,
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    ) -> str:
        try:
            claims = await get_verified_token(session, credentials)
        except HTTPException:
            raise ApiError(401, "unauthorized", "Cần đăng nhập.") from None
        if not await UserRepository(session).has_role(claims.subject, name):
            raise ApiError(403, "forbidden", "Bạn không có quyền thực hiện thao tác này.")
        return claims.subject

    return dependency
