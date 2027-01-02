from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import ADMIN_ROLE, User, UserRole
from app.modules.users.schemas import RoleFilter, StatusFilter


class AdminUserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_users(
        self,
        *,
        q: str | None,
        role: RoleFilter,
        status: StatusFilter,
        page: int,
        size: int,
    ) -> tuple[list[tuple[User, bool]], int]:
        is_admin_expr = exists(
            select(1).where(
                UserRole.user_id == User.id,
                UserRole.role_name == ADMIN_ROLE,
            )
        )
        filters = []
        if q and q.strip():
            term = q.strip()
            first_last = func.concat(
                func.coalesce(User.first_name, ""),
                " ",
                func.coalesce(User.last_name, ""),
            )
            last_first = func.concat(
                func.coalesce(User.last_name, ""),
                " ",
                func.coalesce(User.first_name, ""),
            )
            filters.append(
                or_(
                    User.username.icontains(term, autoescape=True),
                    User.email.icontains(term, autoescape=True),
                    User.first_name.icontains(term, autoescape=True),
                    User.last_name.icontains(term, autoescape=True),
                    first_last.icontains(term, autoescape=True),
                    last_first.icontains(term, autoescape=True),
                )
            )
        if role == "admin":
            filters.append(is_admin_expr)
        elif role == "customer":
            filters.append(~is_admin_expr)

        if status == "active":
            filters.append(User.is_active.is_(True))
        elif status == "inactive":
            filters.append(User.is_active.is_(False))

        count_stmt = select(func.count(User.id)).where(*filters)
        total = int(await self.session.scalar(count_stmt) or 0)

        stmt = (
            select(User, is_admin_expr.label("is_admin"))
            .where(*filters)
            .order_by(User.username.asc(), User.id.asc())
            .offset((page - 1) * size)
            .limit(size)
        )
        rows = (await self.session.execute(stmt)).all()
        return [(row[0], bool(row[1])) for row in rows], total

    async def get_user_for_update(self, user_id: str) -> User | None:
        stmt = select(User).where(User.id == user_id).with_for_update()
        return await self.session.scalar(stmt)

    async def has_admin_role(self, user_id: str) -> bool:
        stmt = select(
            exists(
                select(1).where(
                    UserRole.user_id == user_id,
                    UserRole.role_name == ADMIN_ROLE,
                )
            )
        )
        return bool(await self.session.scalar(stmt))

    async def lock_active_admin_ids(self) -> list[str]:
        stmt = (
            select(User.id)
            .join(UserRole, UserRole.user_id == User.id)
            .where(UserRole.role_name == ADMIN_ROLE, User.is_active.is_(True))
            .with_for_update()
        )
        return list((await self.session.scalars(stmt)).all())

    async def grant_admin_role(self, user_id: str) -> None:
        stmt = (
            pg_insert(UserRole)
            .values(user_id=user_id, role_name=ADMIN_ROLE)
            .on_conflict_do_nothing()
        )
        await self.session.execute(stmt)

    async def revoke_admin_role(self, user_id: str) -> None:
        stmt = delete(UserRole).where(
            UserRole.user_id == user_id,
            UserRole.role_name == ADMIN_ROLE,
        )
        await self.session.execute(stmt)
