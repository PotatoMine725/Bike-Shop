import asyncio
import hashlib
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
)
from app.modules.auth.facebook import verify_facebook_access_token
from app.modules.auth.google import GoogleIdentity, verify_google_id_token
from app.modules.auth.models import (
    ADMIN_ROLE,
    CUSTOMER_ROLE,
    EmailVerificationToken,
    PasswordResetToken,
    User,
)
from app.modules.auth.repository import (
    EmailVerificationRepository,
    PasswordResetRepository,
    UserRepository,
)
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    FirstAdmin,
    LoginRequest,
    RegisterRequest,
)

VERIFICATION_TOKEN_TTL = timedelta(hours=24)
PASSWORD_RESET_TOKEN_TTL = timedelta(minutes=30)


class AuthConflictError(Exception):
    pass


class EmailTakenError(Exception):
    pass


class VerificationTokenError(Exception):
    """`code` is one of invalid_token, token_used, token_expired."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class InvalidCredentialsError(Exception):
    pass


class PasswordChangeError(Exception):
    pass


class PasswordResetTokenError(Exception):
    pass


class GoogleAccountConflict(Exception):
    pass


class FacebookAccountConflict(Exception):
    pass


class FirstAdminError(Exception):
    """The first admin was not created; the message is safe to print."""


class AccountLockedError(Exception):
    pass


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = UserRepository(session)
        self.verifications = EmailVerificationRepository(session)

    async def register(self, request: RegisterRequest) -> tuple[User, str | None]:
        """The new user and, when an email was given, the token to mail to it."""
        if await self.repository.get_by_username(request.username):
            raise AuthConflictError
        if request.email and await self.repository.get_by_email(request.email):
            raise EmailTakenError

        user = User(
            id=str(uuid.uuid4()),
            username=request.username,
            password=hash_password(request.password),
            first_name=request.first_name,
            last_name=request.last_name,
            dob=request.dob,
        )
        try:
            await self.repository.insert(user)
        except IntegrityError as exc:
            raise AuthConflictError from exc
        # Outside the `try`: a missing role must not be reported as a taken username.
        await self.repository.grant_role(user.id, CUSTOMER_ROLE)
        token = None
        if request.email:
            token = secrets.token_urlsafe(32)
            self.verifications.add(
                EmailVerificationToken(
                    user_id=user.id,
                    email=request.email,
                    token_hash=_token_hash(token),
                    expiry_time=datetime.now(UTC) + VERIFICATION_TOKEN_TTL,
                )
            )
        await self.session.commit()
        return user, token

    async def verify_email(self, token: str) -> None:
        row = await self.verifications.lock_by_hash(_token_hash(token))
        if row is None:
            raise VerificationTokenError("invalid_token")
        if row.used_at is not None:
            raise VerificationTokenError("token_used")
        now = datetime.now(UTC)
        if row.expiry_time <= now:
            raise VerificationTokenError("token_expired")

        user = await self.repository.get_by_id(row.user_id)
        user.email, user.email_verified_at = row.email, now
        row.used_at = now
        try:
            await self.session.commit()
        except IntegrityError as exc:  # another account proved this address first
            await self.session.rollback()
            raise EmailTakenError from exc

    async def create_first_admin(self, data: FirstAdmin) -> bool:
        """True if the account was created, False if this username already is an admin."""
        # Concurrent runs queue on this row lock, so the checks below see each other's result.
        if not await self.repository.lock_role(ADMIN_ROLE):
            raise FirstAdminError(
                f"Role '{ADMIN_ROLE}' does not exist. Run `alembic upgrade head` first."
            )
        existing = await self.repository.get_by_username(data.username)
        if existing is not None and await self.repository.has_role(existing.id, ADMIN_ROLE):
            return False
        if await self.repository.role_is_held(ADMIN_ROLE):
            raise FirstAdminError("An admin account already exists. Nothing was changed.")

        taken = FirstAdminError(
            f"Username '{data.username}' is already taken by a non-admin account. "
            "Nothing was changed."
        )
        if existing is not None:
            raise taken
        user = User(
            id=str(uuid.uuid4()),
            username=data.username,
            password=hash_password(data.password),
        )
        try:
            await self.repository.insert(user)
        except IntegrityError as exc:  # registered between the lookup and the insert
            raise taken from exc
        await self.repository.grant_role(user.id, ADMIN_ROLE)
        await self.session.commit()
        return True

    async def login(self, request: LoginRequest) -> tuple[User, str]:
        identifier = request.username.strip()
        user = await self.repository.get_by_username(identifier)
        if user is None and "@" in identifier:
            user = await self.repository.get_by_email(identifier.lower())
        if user is None or not verify_password(request.password, user.password):
            raise InvalidCredentialsError
        if not user.is_active:
            raise AccountLockedError
        return user, create_access_token(user.id, user.username)

    async def login_with_google(self, token: str) -> tuple[User, str]:
        identity = await asyncio.to_thread(
            verify_google_id_token, token, get_settings().google_client_id
        )
        google_email = identity.email.strip().lower()
        user = await self.repository.get_by_google_sub(identity.subject)
        if user is not None:
            if not user.is_active:
                raise AccountLockedError
            return user, create_access_token(user.id, user.username)

        if await self.repository.get_by_email(google_email):
            raise GoogleAccountConflict

        user = User(
            id=str(uuid.uuid4()),
            username=self._google_username(identity),
            password=None,
            email=google_email,
            # `verify_google_id_token` refuses an address that Google has not checked.
            email_verified_at=datetime.now(UTC),
            google_sub=identity.subject,
            first_name=identity.first_name,
            last_name=identity.last_name,
        )
        try:
            await self.repository.insert(user)
            await self.repository.grant_role(user.id, CUSTOMER_ROLE)
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            user = await self.repository.get_by_google_sub(identity.subject)
            if user is not None:
                if not user.is_active:
                    raise AccountLockedError from None
                return user, create_access_token(user.id, user.username)
            if await self.repository.get_by_email(google_email):
                raise GoogleAccountConflict from None
            raise

        return user, create_access_token(user.id, user.username)

    async def login_with_facebook(self, token: str) -> tuple[User, str]:
        settings = get_settings()
        identity = await verify_facebook_access_token(
            token, settings.facebook_app_id, settings.facebook_app_secret
        )
        facebook_email = identity.email.strip().lower() if identity.email else None
        user = await self.repository.get_by_facebook_id(identity.subject)
        if user is not None:
            if not user.is_active:
                raise AccountLockedError
            return user, create_access_token(user.id, user.username)

        if facebook_email and await self.repository.get_by_email(facebook_email):
            raise FacebookAccountConflict

        user = User(
            id=str(uuid.uuid4()),
            username=self._facebook_username(),
            email=facebook_email,
            facebook_id=identity.subject,
            first_name=identity.first_name,
            last_name=identity.last_name,
        )
        try:
            await self.repository.insert(user)
            await self.repository.grant_role(user.id, CUSTOMER_ROLE)
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            user = await self.repository.get_by_facebook_id(identity.subject)
            if user is not None:
                if not user.is_active:
                    raise AccountLockedError from None
                return user, create_access_token(user.id, user.username)
            if facebook_email and await self.repository.get_by_email(facebook_email):
                raise FacebookAccountConflict from None
            raise

        return user, create_access_token(user.id, user.username)

    @staticmethod
    def _google_username(identity: GoogleIdentity) -> str:
        local_part = identity.email.partition("@")[0].lower()
        base = re.sub(r"[^a-z0-9._-]+", "-", local_part).strip(".-_") or "google-user"
        return f"{base[:180]}-{uuid.uuid4().hex[:12]}"

    @staticmethod
    def _facebook_username() -> str:
        return f"facebook-user-{uuid.uuid4().hex[:24]}"

    async def change_password(self, user: User, request: ChangePasswordRequest) -> None:
        if not verify_password(request.current_password, user.password):
            raise PasswordChangeError("Current password is incorrect")
        if request.new_password != request.confirm_password:
            raise PasswordChangeError("New password and confirmation do not match")
        if verify_password(request.new_password, user.password):
            raise PasswordChangeError("New password must differ from current password")

        user.password = hash_password(request.new_password)
        await self.session.commit()

    async def request_password_reset(self, email: str) -> tuple[User, str] | None:
        normalized = email.strip().lower()
        user = await self.repository.get_by_email(normalized)
        if user is None:
            return None

        now = datetime.now(UTC)
        reset_repo = PasswordResetRepository(self.session)
        await reset_repo.invalidate_active_for_user(user.id, now)

        raw_token = secrets.token_urlsafe(32)
        reset_repo.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
                expiry_time=now + PASSWORD_RESET_TOKEN_TTL,
            )
        )
        await self.session.commit()
        return user, raw_token

    async def validate_reset_token(self, token: str) -> None:
        now = datetime.now(UTC)
        reset_repo = PasswordResetRepository(self.session)
        row = await reset_repo.lock_by_hash(hashlib.sha256(token.encode()).hexdigest())
        if row is None or row.used_at is not None or row.expiry_time <= now:
            raise PasswordResetTokenError

    async def reset_password(self, token: str, new_password: str) -> None:
        now = datetime.now(UTC)
        reset_repo = PasswordResetRepository(self.session)
        row = await reset_repo.lock_by_hash(hashlib.sha256(token.encode()).hexdigest())
        if row is None or row.used_at is not None or row.expiry_time <= now:
            raise PasswordResetTokenError

        user = await self.repository.get_by_id(row.user_id)
        if user is None:
            raise PasswordResetTokenError

        user.password = hash_password(new_password)
        row.used_at = now
        await self.session.commit()
