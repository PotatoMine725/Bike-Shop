"""The shared `require_role` dependency (issue #137)."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

import httpx
import jwt
import pytest
from fastapi import Depends, FastAPI
from sqlalchemy import text

from app.core.config import get_settings
from app.core.security import create_access_token, read_access_token
from app.db.session import get_session
from app.modules.auth.deps import require_role
from app.modules.auth.models import User
from app.modules.auth.repository import InvalidatedTokenRepository, UserRepository
from app.modules.chatbot.errors import ApiError, api_error_handler

UNAUTHORIZED = {"code": "unauthorized", "message": "Cần đăng nhập."}

probe_app = FastAPI()
probe_app.add_exception_handler(ApiError, api_error_handler)


@probe_app.get("/probe")
async def probe(user_id: Annotated[str, Depends(require_role("admin"))]) -> str:
    return user_id


@probe_app.get("/customer-probe")
async def customer_probe(user_id: Annotated[str, Depends(require_role("customer"))]) -> str:
    return user_id


@pytest.fixture
async def probe_client(client, session_factory):
    """`client` is only used to empty the user tables around the test."""

    async def override_session():
        async with session_factory() as session:
            yield session

    probe_app.dependency_overrides[get_session] = override_session
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=probe_app), base_url="http://test"
    ) as http:
        yield http
    probe_app.dependency_overrides.clear()


async def add_user(factory, *roles: str) -> str:
    async with factory() as session:
        repository = UserRepository(session)
        user = User(id=str(uuid.uuid4()), username=f"user-{uuid.uuid4().hex[:8]}")
        await repository.insert(user)
        for role in roles:
            await repository.grant_role(user.id, role)
        await session.commit()
        return user.id


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def login_as(user_id: str) -> dict[str, str]:
    return bearer(create_access_token(user_id, "someone"))


def signed(user_id: str, **claims) -> str:
    """A token with the real key; `claims` override the standard ones."""
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {"sub": user_id, "jti": str(uuid.uuid4()), "iat": now}
    payload |= {"exp": now + timedelta(minutes=5), **claims}
    return jwt.encode(payload, settings.auth_secret(), settings.jwt_algorithm)


@pytest.mark.parametrize("case", ["no-header", "garbage", "expired", "logged-out"])
async def test_unauthenticated_is_401(probe_client, session_factory, case):
    admin = await add_user(session_factory, "admin")
    if case == "no-header":
        headers = {}
    elif case == "garbage":
        headers = bearer("not-a-token")
    elif case == "expired":
        headers = bearer(signed(admin, exp=datetime.now(UTC) - timedelta(minutes=1)))
    else:
        token = create_access_token(admin, "someone")
        claims = read_access_token(token)
        async with session_factory() as session:
            await InvalidatedTokenRepository(session).add(claims.token_id, claims.expiry_time)
        headers = bearer(token)

    res = await probe_client.get("/probe", headers=headers)

    assert res.status_code == 401 and res.json() == UNAUTHORIZED


@pytest.mark.parametrize("who", ["customer", "unknown-user"])
async def test_missing_role_is_403(probe_client, session_factory, who):
    if who == "customer":
        user_id = await add_user(session_factory, "customer")
    else:
        user_id = str(uuid.uuid4())

    res = await probe_client.get("/probe", headers=login_as(user_id))

    assert res.status_code == 403
    assert res.json() == {
        "code": "forbidden",
        "message": "Bạn không có quyền thực hiện thao tác này.",
    }


async def test_admin_passes(probe_client, session_factory):
    admin = await add_user(session_factory, "admin")

    res = await probe_client.get("/probe", headers=login_as(admin))

    assert res.status_code == 200 and res.json() == admin


async def test_revocation_is_immediate(probe_client, session_factory):
    admin = await add_user(session_factory, "admin")
    headers = login_as(admin)
    assert (await probe_client.get("/probe", headers=headers)).status_code == 200

    async with session_factory() as session:
        await session.execute(text("DELETE FROM user_roles"))
        await session.commit()

    assert (await probe_client.get("/probe", headers=headers)).status_code == 403


async def test_role_claim_in_the_token_is_ignored(probe_client, session_factory):
    customer = await add_user(session_factory, "customer")

    res = await probe_client.get("/probe", headers=bearer(signed(customer, roles=["admin"])))

    assert res.status_code == 403


async def test_other_role_name(probe_client, session_factory):
    customer = await add_user(session_factory, "customer")
    admin = await add_user(session_factory, "admin")

    allowed = await probe_client.get("/customer-probe", headers=login_as(customer))
    refused = await probe_client.get("/customer-probe", headers=login_as(admin))

    assert allowed.status_code == 200 and refused.status_code == 403


def test_openapi_shows_the_lock():
    assert probe_app.openapi()["paths"]["/probe"]["get"]["security"] == [{"HTTPBearer": []}]
