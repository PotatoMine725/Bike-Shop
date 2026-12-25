"""The chatbot must read the same tokens the auth module issues (issue #59): same key and
algorithm, revoked tokens rejected, and the admin role taken from `user_roles`."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import get_session
from app.main import app
from app.modules.auth.models import Role, UserRole

from .test_chat_api import ANSWER, Api

KB = "/api/admin/kb-documents"
LONG_KEY = "a-different-signing-key-of-32-bytes!!"


@pytest.fixture
async def stack(session_factory, redis_client):
    """Real auth router + real chatbot routers over the same committing database."""

    async def override_session():
        async with session_factory() as session:
            yield session

    async def wipe() -> None:
        async with session_factory() as s:
            await s.execute(text("TRUNCATE invalidated_token, users CASCADE"))
            await s.execute(text("DELETE FROM roles WHERE name = 'admin'"))
            await s.commit()

    app.dependency_overrides[get_session] = override_session
    await wipe()
    api = Api(session_factory, redis_client)
    yield api
    await api.client.aclose()
    await wipe()
    app.dependency_overrides.clear()


async def login(client: httpx.AsyncClient, username: str = "baopham") -> tuple[str, dict]:
    body = {
        "username": username,
        "password": "123456",
        "first_name": "Bao",
        "last_name": "Pham",
        "dob": "2003-01-01",
    }
    assert (await client.post("/api/auth/register", json=body)).status_code == 201
    res = await client.post("/api/auth/login", json={"username": username, "password": "123456"})
    assert res.status_code == 200
    token = res.json()["data"]["access_token"]
    return jwt.decode(token, options={"verify_signature": False})["sub"], bearer(token)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def grant_admin(session_factory, user_id: str) -> None:
    async with session_factory() as s:
        s.add(Role(name="admin"))
        await s.flush()
        s.add(UserRole(user_id=user_id, role_name="admin"))
        await s.commit()


def forged(claims: dict, key: str | None = None, algorithm: str | None = None) -> dict[str, str]:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {"iat": now, "exp": now + timedelta(minutes=5), **claims}
    token = jwt.encode(payload, key or settings.auth_secret(), algorithm or settings.jwt_algorithm)
    return bearer(token)


async def test_admin_role_comes_from_user_roles_not_the_token(stack, session_factory):
    user_id, headers = await login(stack.client)
    assert (await stack.client.get(KB, headers=headers)).status_code == 403

    await grant_admin(session_factory, user_id)

    # The same token, issued before the grant, now passes: role is read per request.
    assert (await stack.client.get(KB, headers=headers)).status_code == 200


async def test_role_claim_in_a_token_grants_nothing(stack):
    user_id, _ = await login(stack.client)
    headers = forged({"sub": user_id, "jti": str(uuid.uuid4()), "role": "admin"})

    res = await stack.client.get(KB, headers=headers)

    assert res.status_code == 403 and res.json()["code"] == "forbidden"


async def test_logged_out_token_is_a_guest_for_chat_and_admin(stack, session_factory):
    user_id, headers = await login(stack.client)
    await grant_admin(session_factory, user_id)
    sid = await stack.new_session(headers)
    assert (await stack.client.get(f"/api/chat/sessions/{sid}", headers=headers)).status_code == 200

    assert (await stack.client.post("/api/auth/logout", headers=headers)).status_code == 200

    assert (await stack.client.get(f"/api/chat/sessions/{sid}", headers=headers)).status_code == 404
    assert (await stack.client.get(KB, headers=headers)).status_code == 401
    fresh = await stack.new_session(headers)  # created as a guest, so anyone may read it
    assert (await stack.client.get(f"/api/chat/sessions/{fresh}")).status_code == 200


@pytest.mark.parametrize(
    ("key", "algorithm"),
    [(LONG_KEY, "HS256"), (None, "HS512")],
    ids=["separate-jwt_secret_key", "other-algorithm"],
)
async def test_login_token_is_honoured_when_signing_config_differs(
    stack, monkeypatch, key, algorithm
):
    settings = get_settings()
    if key:
        monkeypatch.setattr(settings, "jwt_secret_key", key)
        assert settings.jwt_secret != settings.auth_secret()
    monkeypatch.setattr(settings, "jwt_algorithm", algorithm)
    _, headers = await login(stack.client)

    sid = await stack.new_session(headers)

    assert (await stack.client.get(f"/api/chat/sessions/{sid}", headers=headers)).status_code == 200
    assert (await stack.client.get(f"/api/chat/sessions/{sid}")).status_code == 404  # owned


async def test_token_signed_with_the_wrong_key_is_a_guest(stack):
    headers = forged({"sub": str(uuid.uuid4()), "jti": str(uuid.uuid4())}, key=LONG_KEY)
    sid = await stack.new_session(headers)

    assert (await stack.client.get(f"/api/chat/sessions/{sid}")).status_code == 200  # guest-owned


@pytest.mark.parametrize(
    "claims",
    [{"sub": 123, "jti": "j"}, {"sub": "u1"}, {"sub": "u1", "jti": ""}, {"jti": "j"}],
    ids=["int-sub", "no-jti", "empty-jti", "no-sub"],
)
async def test_token_missing_required_claims_is_a_guest(stack, claims):
    sid = await stack.new_session(forged(claims))

    assert (await stack.client.get(f"/api/chat/sessions/{sid}")).status_code == 200  # guest-owned


async def test_unknown_user_is_not_admin(stack):
    headers = forged({"sub": str(uuid.uuid4()), "jti": str(uuid.uuid4())})

    assert (await stack.client.get(KB, headers=headers)).status_code == 403


async def test_chat_still_works_for_a_logged_in_user(stack):
    _, headers = await login(stack.client)
    sid = await stack.new_session(headers)
    stack.script(ANSWER)

    assert (await stack.send(sid, headers=headers)).status_code == 200
