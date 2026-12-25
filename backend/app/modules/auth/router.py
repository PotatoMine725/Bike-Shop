from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import TOKEN_ERRORS, AccessTokenClaims, read_access_token
from app.db.session import get_session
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
    GoogleLoginRequest,
    GoogleLoginResponse,
    LoginRequest,
    LoginResponse,
    RegisterRequest,
    RegisterResponse,
    UserResponse,
)
from app.modules.auth.service import (
    AuthConflictError,
    AuthService,
    FacebookAccountConflict,
    GoogleAccountConflict,
    InvalidCredentialsError,
    PasswordChangeError,
)

router = APIRouter(prefix="/auth", tags=["auth"])
Session = Annotated[AsyncSession, Depends(get_session)]
bearer_scheme = HTTPBearer(auto_error=False)


def _user_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        username=user.username,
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
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    return user


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(request: RegisterRequest, session: Session) -> RegisterResponse:
    try:
        user = await AuthService(session).register(request)
    except AuthConflictError:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"message": "Username already exists"},
        )

    return RegisterResponse(message="Register successfully", data=_user_response(user))


@router.post("/login")
async def login(request: LoginRequest, session: Session) -> LoginResponse:
    try:
        user, access_token = await AuthService(session).login(request)
    except InvalidCredentialsError:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"message": "Invalid username or password"},
        )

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
