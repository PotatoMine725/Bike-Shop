from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.deps import require_role
from app.modules.auth.models import ADMIN_ROLE
from app.modules.users.schemas import (
    AdminUserOut,
    AdminUserPage,
    AdminUserPatch,
    RoleFilter,
    StatusFilter,
)
from app.modules.users.service import AdminUserService

router = APIRouter(prefix="/admin/users", tags=["admin users"])

AdminId = Annotated[str, Depends(require_role(ADMIN_ROLE))]
Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("", response_model=AdminUserPage)
async def list_users(
    _: AdminId,
    session: Session,
    q: str | None = None,
    role: RoleFilter = "all",
    status: StatusFilter = "all",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 10,
) -> AdminUserPage:
    return await AdminUserService(session).list_users(
        q=q,
        role=role,
        status=status,
        page=page,
        size=size,
    )


@router.patch("/{user_id}", response_model=AdminUserOut)
async def update_user(
    user_id: str,
    patch: AdminUserPatch,
    actor_id: AdminId,
    session: Session,
) -> AdminUserOut:
    return await AdminUserService(session).update_user(
        actor_id=actor_id,
        target_id=user_id,
        patch=patch,
    )
