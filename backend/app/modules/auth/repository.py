from datetime import datetime

from sqlalchemy import insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import (
    EmailVerificationToken,
    InvalidatedToken,
    PasswordResetToken,
    Role,
    User,
    UserRole,
)


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_username(self, username: str) -> User | None:
        return await self.session.scalar(select(User).where(User.username == username))

    async def get_by_id(self, user_id: str) -> User | None:
        return await self.session.get(User, user_id)

    async def get_by_email(self, email: str) -> User | None:
        return await self.session.scalar(select(User).where(User.email == email))

    async def get_by_google_sub(self, google_sub: str) -> User | None:
        return await self.session.scalar(select(User).where(User.google_sub == google_sub))

    async def get_by_facebook_id(self, facebook_id: str) -> User | None:
        return await self.session.scalar(select(User).where(User.facebook_id == facebook_id))

    async def has_role(self, user_id: str, role_name: str) -> bool:
        found = await self.session.scalar(
            select(UserRole.user_id).where(
                UserRole.user_id == user_id, UserRole.role_name == role_name
            )
        )
        return found is not None

    async def lock_role(self, role_name: str) -> bool:
        """Holds the role row until the transaction ends; False if the role does not exist."""
        found = await self.session.scalar(
            select(Role.name).where(Role.name == role_name).with_for_update()
        )
        return found is not None

    async def role_is_held(self, role_name: str) -> bool:
        found = await self.session.scalar(
            select(UserRole.user_id).where(UserRole.role_name == role_name).limit(1)
        )
        return found is not None

    async def list_roles(self, user_id: str) -> list[str]:
        names = await self.session.scalars(
            select(UserRole.role_name)
            .where(UserRole.user_id == user_id)
            .order_by(UserRole.role_name)
        )
        return list(names)

    async def insert(self, user: User) -> None:
        """Flushes so that a taken username or social id fails here; the caller commits."""
        self.session.add(user)
        await self.session.flush()

    async def grant_role(self, user_id: str, role_name: str) -> None:
        await self.session.execute(insert(UserRole).values(user_id=user_id, role_name=role_name))


class EmailVerificationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def add(self, token: EmailVerificationToken) -> None:
        self.session.add(token)

    async def lock_by_hash(self, token_hash: str) -> EmailVerificationToken | None:
        """Holds the row until the transaction ends, so one link cannot be used twice at once."""
        return await self.session.scalar(
            select(EmailVerificationToken)
            .where(EmailVerificationToken.token_hash == token_hash)
            .with_for_update()
        )


class PasswordResetRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def add(self, token: PasswordResetToken) -> None:
        self.session.add(token)

    async def invalidate_active_for_user(self, user_id: str, now: datetime) -> None:
        await self.session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user_id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )

    async def lock_by_hash(self, token_hash: str) -> PasswordResetToken | None:
        return await self.session.scalar(
            select(PasswordResetToken)
            .where(PasswordResetToken.token_hash == token_hash)
            .with_for_update()
        )


class InvalidatedTokenRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def contains(self, token_id: str) -> bool:
        return await self.session.get(InvalidatedToken, token_id) is not None

    async def add(self, token_id: str, expiry_time: datetime) -> bool:
        self.session.add(InvalidatedToken(id=token_id, expiry_time=expiry_time))
        try:
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            return False
        return True
