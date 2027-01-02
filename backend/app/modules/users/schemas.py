from typing import Literal

from pydantic import BaseModel

RoleFilter = Literal["all", "customer", "admin"]
StatusFilter = Literal["all", "active", "inactive"]
UserRoleValue = Literal["customer", "admin"]


class AdminUserOut(BaseModel):
    id: str
    username: str
    first_name: str | None
    last_name: str | None
    email: str | None
    role: UserRoleValue
    is_active: bool


class AdminUserPage(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    size: int


class AdminUserPatch(BaseModel):
    is_active: bool | None = None
    role: UserRoleValue | None = None
