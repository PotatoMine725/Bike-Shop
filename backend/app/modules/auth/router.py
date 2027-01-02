import logging
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import TOKEN_ERRORS, AccessTokenClaims, read_access_token
from app.db.session import get_session
from app.modules.auth import notify
from app.modules.auth.facebook import (
    FacebookAPIUnavailable,
    FacebookLoginNotConfigured,
    FacebookTokenError,
)
from app.modules.auth.google import GoogleLoginNotConfigured, GoogleTokenError
from app.modules.auth.models import User
from app.modules.auth.repository import InvalidatedTokenRepository, UserRepository
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    CurrentUserResponse,
    FacebookLoginRequest,
    FacebookLoginResponse,
    ForgotPasswordRequest,
    GoogleLoginRequest,
    GoogleLoginResponse,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.modules.auth.service import (
    AccountLockedError,
    AuthConflictError,
    AuthService,
    EmailTakenError,
    FacebookAccountConflict,
    GoogleAccountConflict,
    InvalidCredentialsError,
    PasswordChangeError,
    PasswordResetTokenError,
    VerificationTokenError,
)
from app.modules.chatbot.deps import client_ip
from app.modules.chatbot.errors import ApiError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])
Session = Annotated[AsyncSession, Depends(get_session)]
bearer_scheme = HTTPBearer(auto_error=False)

_TOKEN_MESSAGES = {
    "invalid_token": "Liên kết xác thực không hợp lệ.",
    "token_used": "Liên kết xác thực đã được sử dụng.",
    "token_expired": "Liên kết xác thực đã hết hạn.",
}


def _email_taken() -> ApiError:
    # A new one each time: a shared instance would keep every earlier request's frames alive.
    return ApiError(409, "email_taken", "Email này đã được dùng cho một tài khoản khác.")


def _user_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        first_name=user.first_name,
        last_name=user.last_name,
        dob=user.dob,
    )


async def get_verified_token(
    session: Session,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AccessTokenClaims:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authorization header",
        )

    try:
        claims = read_access_token(credentials.credentials)
    except TOKEN_ERRORS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from None

    if await InvalidatedTokenRepository(session).contains(claims.token_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked",
        )
    return claims


async def get_current_user(
    session: Session,
    claims: Annotated[AccessTokenClaims, Depends(get_verified_token)],
) -> User:
    user = await UserRepository(session).get_by_id(claims.subject)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    return user


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    request: RegisterRequest,
    session: Session,
    background_tasks: BackgroundTasks,
    http_request: Request,
) -> RegisterResponse:
    limiter = http_request.app.state.registration_limiter
    decision = await limiter.check(client_ip(http_request), request.email)
    if not decision.allowed:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "code": "rate_limited",
                "message": "Bạn đăng ký quá nhiều lần. Vui lòng thử lại sau.",
            },
            headers={"Retry-After": str(decision.retry_after)},
        )
    try:
        try:
            user, token = await AuthService(session).register(request)
        except Exception:
            await limiter.release_email(request.email)
            raise
    except EmailTakenError:
        raise _email_taken() from None
    except AuthConflictError:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"message": "Tên đăng nhập đã tồn tại."},
        )

    if token:
        if await limiter.allow_mail():
            background_tasks.add_task(
                notify.enqueue_verification_email, user.id, request.email, token
            )
        else:
            logger.warning("Daily verification mail cap reached: no mail for user %s", user.id)
    return RegisterResponse(message="Register successfully", data=_user_response(user))


@router.post("/verify-email")
async def verify_email(request: VerifyEmailRequest, session: Session) -> dict[str, str]:
    try:
        await AuthService(session).verify_email(request.token)
    except VerificationTokenError as exc:
        raise ApiError(400, exc.code, _TOKEN_MESSAGES[exc.code]) from None
    except EmailTakenError:
        raise _email_taken() from None
    return {"message": "Email verified successfully"}


@router.post("/login")
async def login(request: LoginRequest, session: Session) -> LoginResponse:
    try:
        user, access_token = await AuthService(session).login(request)
    except InvalidCredentialsError:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"message": "Invalid username or password"},
        )
    except AccountLockedError:
        raise ApiError(403, "account_locked", "Tài khoản đã bị khoá.") from None

    return LoginResponse(
        message="Login successfully",
        data={
            "access_token": access_token,
            "token_type": "bearer",
            "user": _user_response(user),
        },
    )


@router.post("/google", response_model=GoogleLoginResponse)
async def google_login(request: GoogleLoginRequest, session: Session) -> GoogleLoginResponse:
    try:
        user, access_token = await AuthService(session).login_with_google(request.id_token)
    except GoogleTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google ID token or unverified email",
        ) from None
    except GoogleAccountConflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "An account with this email already exists; sign in and link Google "
                "from account settings"
            ),
        ) from None
    except GoogleLoginNotConfigured:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Google login is not configured",
        ) from None
    except AccountLockedError:
        raise ApiError(403, "account_locked", "Tài khoản đã bị khoá.") from None

    return GoogleLoginResponse(
        message="Google login successfully",
        data={
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
            },
        },
    )


@router.post("/facebook", response_model=FacebookLoginResponse)
async def facebook_login(request: FacebookLoginRequest, session: Session) -> FacebookLoginResponse:
    try:
        user, access_token = await AuthService(session).login_with_facebook(request.access_token)
    except FacebookTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Facebook access token",
        ) from None
    except FacebookAccountConflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "An account with this email already exists; sign in and link Facebook "
                "from account settings"
            ),
        ) from None
    except FacebookLoginNotConfigured:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Facebook login is not configured",
        ) from None
    except AccountLockedError:
        raise ApiError(403, "account_locked", "Tài khoản đã bị khoá.") from None
    except FacebookAPIUnavailable:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Facebook authentication service is unavailable",
        ) from None

    return FacebookLoginResponse(
        message="Facebook login successfully",
        data={
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
            },
        },
    )


@router.post("/logout")
async def logout(
    session: Session,
    claims: Annotated[AccessTokenClaims, Depends(get_verified_token)],
) -> dict[str, str]:
    added = await InvalidatedTokenRepository(session).add(claims.token_id, claims.expiry_time)
    if not added:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked",
        )
    return {"message": "Logout successfully"}


@router.post("/change-password")
async def change_password(
    request: ChangePasswordRequest,
    session: Session,
    current_user: Annotated[User, Depends(get_current_user)],
) -> dict[str, str]:
    try:
        await AuthService(session).change_password(current_user, request)
    except PasswordChangeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"message": "Password changed successfully"}


@router.get("/me")
async def me(
    session: Session,
    current_user: Annotated[User, Depends(get_current_user)],
) -> CurrentUserResponse:
    roles = await UserRepository(session).list_roles(current_user.id)
    return CurrentUserResponse(**_user_response(current_user).model_dump(), roles=roles)


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    session: Session,
) -> MessageResponse:
    rate_limiter = getattr(request.app.state, "rate_limiter", None)
    if rate_limiter is not None:
        client_ip = request.client.host if request.client else "unknown"
        decision = await rate_limiter.check_password_reset(f"{client_ip}:{body.email.lower()}")
        if not decision.allowed:
            raise ApiError(
                429,
                "rate_limited",
                "Bạn đã yêu cầu đặt lại mật khẩu quá nhiều lần. Vui lòng thử lại sau.",
            )

    issued = await AuthService(session).request_password_reset(body.email)
    if issued is not None:
        user, raw_token = issued
        if user.email:
            background_tasks.add_task(
                notify.enqueue_password_reset_email, user.id, user.email, raw_token
            )

    return MessageResponse(
        message="Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu."
    )


@router.get("/reset-password/validate", response_model=MessageResponse)
async def validate_reset_password_token(
    token: str,
    session: Session,
) -> MessageResponse:
    try:
        await AuthService(session).validate_reset_token(token)
    except PasswordResetTokenError:
        raise ApiError(
            400,
            "invalid_reset_token",
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
        ) from None
    return MessageResponse(message="Token hợp lệ.")


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    body: ResetPasswordRequest,
    session: Session,
) -> MessageResponse:
    try:
        await AuthService(session).reset_password(body.token, body.new_password)
    except PasswordResetTokenError:
        raise ApiError(
            400,
            "invalid_reset_token",
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
        ) from None
    return MessageResponse(message="Đặt lại mật khẩu thành công.")
