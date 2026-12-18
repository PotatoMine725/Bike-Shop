import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
)
from app.modules.auth.models import User
from app.modules.auth.repository import UserRepository
from app.modules.auth.schemas import ChangePasswordRequest, LoginRequest, RegisterRequest


class AuthConflictError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


class PasswordChangeError(Exception):
    pass


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = UserRepository(session)

    async def register(self, request: RegisterRequest) -> User:
        if await self.repository.get_by_username(request.username):
            raise AuthConflictError

        user = User(
            id=str(uuid.uuid4()),
            username=request.username,
            password=hash_password(request.password),
            first_name=request.first_name,
            last_name=request.last_name,
            dob=request.dob,
        )
        try:
            return await self.repository.add(user)
        except IntegrityError as exc:
            raise AuthConflictError from exc

    async def login(self, request: LoginRequest) -> tuple[User, str]:
        user = await self.repository.get_by_username(request.username)
        if user is None or not verify_password(request.password, user.password):
            raise InvalidCredentialsError
        return user, create_access_token(user.id)

    async def change_password(self, user: User, request: ChangePasswordRequest) -> None:
        if not verify_password(request.current_password, user.password):
            raise PasswordChangeError("Current password is incorrect")
        if request.new_password != request.confirm_password:
            raise PasswordChangeError("New password and confirmation do not match")
        if verify_password(request.new_password, user.password):
            raise PasswordChangeError("New password must differ from current password")

        user.password = hash_password(request.new_password)
        await self.session.commit()
