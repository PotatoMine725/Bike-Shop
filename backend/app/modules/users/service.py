from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import ADMIN_ROLE, CUSTOMER_ROLE, User
from app.modules.chatbot.errors import ApiError
from app.modules.users.repository import AdminUserRepository
from app.modules.users.schemas import (
    AdminUserOut,
    AdminUserPage,
    AdminUserPatch,
    RoleFilter,
    StatusFilter,
)


def _to_out(user: User, is_admin: bool) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        username=user.username,
        first_name=user.first_name,
        last_name=user.last_name,
        email=user.email,
        role=ADMIN_ROLE if is_admin else CUSTOMER_ROLE,
        is_active=user.is_active,
    )


class AdminUserService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = AdminUserRepository(session)

    async def list_users(
        self,
        *,
        q: str | None = None,
        role: RoleFilter = "all",
        status: StatusFilter = "all",
        page: int = 1,
        size: int = 10,
    ) -> AdminUserPage:
        rows, total = await self.repo.list_users(
            q=q,
            role=role,
            status=status,
            page=page,
            size=size,
        )
        return AdminUserPage(
            items=[_to_out(user, is_admin) for user, is_admin in rows],
            total=total,
            page=page,
            size=size,
        )

    async def update_user(
        self,
        *,
        actor_id: str,
        target_id: str,
        patch: AdminUserPatch,
    ) -> AdminUserOut:
        await self.session.execute(select(func.pg_advisory_xact_lock(1930)))
        user = await self.repo.get_user_for_update(target_id)
        if user is None:
            raise ApiError(404, "user_not_found", "Không tìm thấy người dùng.")

        currently_admin = await self.repo.has_admin_role(target_id)
        new_is_active = patch.is_active if patch.is_active is not None else user.is_active
        new_is_admin = (patch.role == ADMIN_ROLE) if patch.role is not None else currently_admin

        if target_id == actor_id and (not new_is_active or not new_is_admin):
            raise ApiError(
                409,
                "cannot_modify_self",
                "Không thể tự khoá hoặc tự hạ quyền tài khoản của chính mình.",
            )

        if currently_admin and user.is_active and (not new_is_active or not new_is_admin):
            active_admin_ids = await self.repo.lock_active_admin_ids()
            if len(active_admin_ids) <= 1 and target_id in active_admin_ids:
                raise ApiError(
                    409,
                    "last_admin",
                    "Không thể khoá hoặc hạ quyền quản trị viên cuối cùng.",
                )

        user.is_active = new_is_active
        if patch.role is not None:
            if new_is_admin and not currently_admin:
                await self.repo.grant_admin_role(target_id)
            elif not new_is_admin and currently_admin:
                await self.repo.revoke_admin_role(target_id)

        await self.session.commit()
        return _to_out(user, new_is_admin)
