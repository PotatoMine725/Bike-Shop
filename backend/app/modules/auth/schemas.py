import re
from datetime import date
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, field_validator

# ASCII dot-atoms only, so that a typo such as `a,b@example.com` is refused instead of accepted
# and then never delivered.
_ATOM = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
_LABEL = r"[A-Za-z0-9-]+"
EMAIL_PATTERN = rf"^{_ATOM}(\.{_ATOM})*@{_LABEL}(\.{_LABEL})+$"


def check_strong_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 UTF-8 bytes")
    if not re.fullmatch(
        r"(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}",
        password,
    ):
        raise ValueError("Password must contain uppercase, lowercase, a digit, and a symbol")
    return password


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=72)
    first_name: str = Field(min_length=1, max_length=255)
    last_name: str = Field(min_length=1, max_length=255)
    dob: date
    # Optional so that clients without the field keep working.
    email: (
        Annotated[
            str,
            StringConstraints(
                strip_whitespace=True, to_lower=True, max_length=254, pattern=EMAIL_PATTERN
            ),
        ]
        | None
    ) = None


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=1, max_length=255)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=72)


class UserResponse(BaseModel):
    id: str
    username: str
    first_name: str | None
    last_name: str | None
    dob: date | None


class CurrentUserResponse(UserResponse):
    roles: list[str]


class RegisterData(BaseModel):
    id: str
    username: str
    first_name: str | None
    last_name: str | None
    dob: date | None


class RegisterResponse(BaseModel):
    message: str
    data: UserResponse


class LoginData(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


class LoginResponse(BaseModel):
    message: str
    data: LoginData


class GoogleLoginRequest(BaseModel):
    id_token: str = Field(min_length=1, max_length=8192)


class GoogleUserResponse(BaseModel):
    id: str
    username: str
    email: str
    first_name: str | None
    last_name: str | None


class GoogleLoginData(BaseModel):
    access_token: str
    token_type: str
    user: GoogleUserResponse


class GoogleLoginResponse(BaseModel):
    message: str
    data: GoogleLoginData


class FacebookLoginRequest(BaseModel):
    access_token: str = Field(min_length=1, max_length=8192)


class FacebookUserResponse(BaseModel):
    id: str
    username: str
    email: str | None
    first_name: str | None
    last_name: str | None


class FacebookLoginData(BaseModel):
    access_token: str
    token_type: str
    user: FacebookUserResponse


class FacebookLoginResponse(BaseModel):
    message: str
    data: FacebookLoginData


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)
    confirm_password: str = Field(min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def validate_password_complexity(cls, password: str) -> str:
        return check_strong_password(password)


class FirstAdmin(BaseModel):
    """Input of the `create_admin` command: the change-password rule, not the sign-up one."""

    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=255)]
    password: Annotated[
        str,
        Field(min_length=8, max_length=72, repr=False),
        AfterValidator(check_strong_password),
    ]
