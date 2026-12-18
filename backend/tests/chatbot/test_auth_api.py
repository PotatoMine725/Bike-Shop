import datetime
import uuid

import httpx
import jwt
import pytest
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.security import verify_password
from app.db.session import get_session
from app.main import app
from app.modules.auth.models import InvalidatedToken, User


@pytest.fixture
async def auth_client(session_factory):
    async def override_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = override_session

    async with session_factory() as session:
        await session.execute(text("TRUNCATE invalidated_token, users CASCADE"))
        await session.commit()

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client

    async with session_factory() as session:
        await session.execute(text("TRUNCATE invalidated_token, users CASCADE"))
        await session.commit()
    app.dependency_overrides.clear()


REGISTER = {
    "username": "baopham",
    "password": "123456",
    "first_name": "Thai Bao",
    "last_name": "Pham",
    "dob": "2003-01-01",
}


def test_openapi_declares_bearer_only_for_protected_auth_routes():
    schema = app.openapi()
    paths = schema["paths"]
    security_schemes = schema["components"]["securitySchemes"]

    assert app.docs_url == "/docs"
    assert security_schemes["HTTPBearer"]["type"] == "http"
    assert security_schemes["HTTPBearer"]["scheme"] == "bearer"
    assert paths["/api/auth/me"]["get"]["security"] == [{"HTTPBearer": []}]
    assert paths["/api/auth/logout"]["post"]["security"] == [{"HTTPBearer": []}]
    assert paths["/api/auth/change-password"]["post"]["security"] == [{"HTTPBearer": []}]
    assert "security" not in paths["/api/auth/register"]["post"]
    assert "security" not in paths["/api/auth/login"]["post"]


async def test_swagger_docs_are_available_at_root():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/docs")

    assert response.status_code == 200
    assert "/api/openapi.json" in response.text


async def test_register_login_me_and_password_hash(auth_client, session_factory):
    response = await auth_client.post("/api/auth/register", json=REGISTER)
    assert response.status_code == 201
    data = response.json()["data"]
    uuid.UUID(data["id"])
    assert data["username"] == "baopham"
    assert "password" not in response.text

    async with session_factory() as session:
        user = await session.scalar(select(User).where(User.username == "baopham"))
        assert user is not None
        assert user.password != "123456"
        assert user.password.startswith("$2")

    login = await auth_client.post(
        "/api/auth/login",
        json={"username": "baopham", "password": "123456"},
    )
    assert login.status_code == 200
    token = login.json()["data"]["access_token"]

    me = await auth_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["username"] == "baopham"


async def test_duplicate_register_returns_conflict(auth_client):
    assert (await auth_client.post("/api/auth/register", json=REGISTER)).status_code == 201
    response = await auth_client.post("/api/auth/register", json=REGISTER)
    assert response.status_code == 409


async def test_login_rejects_unknown_user_and_wrong_password(auth_client):
    unknown = await auth_client.post(
        "/api/auth/login",
        json={"username": "missing", "password": "123456"},
    )
    assert unknown.status_code == 401

    await auth_client.post("/api/auth/register", json=REGISTER)
    wrong = await auth_client.post(
        "/api/auth/login",
        json={"username": "baopham", "password": "wrong-password"},
    )
    assert wrong.status_code == 401


async def test_me_rejects_missing_invalid_and_expired_tokens(auth_client):
    assert (await auth_client.get("/api/auth/me")).status_code == 401

    wrong_signature = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "exp": datetime.datetime.now(datetime.UTC) + datetime.timedelta(minutes=5),
        },
        "wrong-secret",
        "HS256",
    )
    assert (
        await auth_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {wrong_signature}"}
        )
    ).status_code == 401

    expired = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "exp": datetime.datetime.now(datetime.UTC) - datetime.timedelta(seconds=1),
        },
        get_settings().auth_secret(),
        get_settings().jwt_algorithm,
    )
    assert (
        await auth_client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"})
    ).status_code == 401

    missing_jti = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "exp": datetime.datetime.now(datetime.UTC) + datetime.timedelta(minutes=5),
        },
        get_settings().auth_secret(),
        get_settings().jwt_algorithm,
    )
    assert (
        await auth_client.get("/api/auth/me", headers={"Authorization": f"Bearer {missing_jti}"})
    ).status_code == 401


async def _register_and_login(auth_client, password: str = REGISTER["password"]) -> str:
    register_body = {**REGISTER, "password": password}
    registered = await auth_client.post("/api/auth/register", json=register_body)
    assert registered.status_code == 201
    response = await auth_client.post(
        "/api/auth/login",
        json={"username": REGISTER["username"], "password": password},
    )
    assert response.status_code == 200
    return response.json()["data"]["access_token"]


async def test_logout_revokes_jti_and_old_token_fails_me(auth_client, session_factory):
    token = await _register_and_login(auth_client)
    claims = jwt.decode(token, options={"verify_signature": False})
    response = await auth_client.post(
        "/api/auth/logout", headers={"Authorization": f"Bearer {token}"}
    )

    assert response.status_code == 200
    assert response.json() == {"message": "Logout successfully"}
    me = await auth_client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 401

    async with session_factory() as session:
        revoked = await session.get(InvalidatedToken, claims["jti"])
        assert revoked is not None
        assert revoked.expiry_time.timestamp() == pytest.approx(claims["exp"], abs=1)


async def test_logout_rejects_missing_invalid_expired_missing_jti_and_replayed_tokens(
    auth_client,
):
    assert (await auth_client.post("/api/auth/logout")).status_code == 401
    now = datetime.datetime.now(datetime.UTC)
    wrong_signature = jwt.encode(
        {"sub": "user", "jti": "bad-signature", "exp": now + datetime.timedelta(minutes=5)},
        "wrong-secret",
        "HS256",
    )
    expired = jwt.encode(
        {"sub": "user", "jti": "expired", "exp": now - datetime.timedelta(seconds=1)},
        get_settings().auth_secret(),
        get_settings().jwt_algorithm,
    )
    missing_jti = jwt.encode(
        {"sub": "user", "exp": now + datetime.timedelta(minutes=5)},
        get_settings().auth_secret(),
        get_settings().jwt_algorithm,
    )
    for token in (wrong_signature, expired, missing_jti):
        response = await auth_client.post(
            "/api/auth/logout", headers={"Authorization": f"Bearer {token}"}
        )
        assert response.status_code == 401

    token = await _register_and_login(auth_client)
    headers = {"Authorization": f"Bearer {token}"}
    assert (await auth_client.post("/api/auth/logout", headers=headers)).status_code == 200
    assert (await auth_client.post("/api/auth/logout", headers=headers)).status_code == 401


async def test_change_password_updates_hash_and_login_password(auth_client, session_factory):
    old_password = "OldPassword123!"
    new_password = "NewPassword456!"
    token = await _register_and_login(auth_client, old_password)
    headers = {"Authorization": f"Bearer {token}"}
    response = await auth_client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": old_password,
            "new_password": new_password,
            "confirm_password": new_password,
            "user_id": "some-other-user",
        },
    )

    assert response.status_code == 200
    assert response.json() == {"message": "Password changed successfully"}
    assert "password" not in response.text
    async with session_factory() as session:
        user = await session.scalar(select(User).where(User.username == REGISTER["username"]))
        assert user is not None
        assert user.password != new_password
        assert user.password.startswith("$2")
        assert verify_password(new_password, user.password)

    old_login = await auth_client.post(
        "/api/auth/login",
        json={"username": REGISTER["username"], "password": old_password},
    )
    new_login = await auth_client.post(
        "/api/auth/login",
        json={"username": REGISTER["username"], "password": new_password},
    )
    assert old_login.status_code == 401
    assert new_login.status_code == 200


async def test_change_password_rejects_wrong_current_mismatch_same_and_unauthorized(
    auth_client,
):
    old_password = "OldPassword123!"
    token = await _register_and_login(auth_client, old_password)
    headers = {"Authorization": f"Bearer {token}"}
    request = {
        "current_password": old_password,
        "new_password": "NewPassword456!",
        "confirm_password": "NewPassword456!",
    }

    wrong_current = await auth_client.post(
        "/api/auth/change-password",
        headers=headers,
        json={**request, "current_password": "WrongPassword123!"},
    )
    mismatch = await auth_client.post(
        "/api/auth/change-password",
        headers=headers,
        json={**request, "confirm_password": "OtherPassword789!"},
    )
    same = await auth_client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": old_password,
            "new_password": old_password,
            "confirm_password": old_password,
        },
    )
    no_token = await auth_client.post("/api/auth/change-password", json=request)
    invalid_token = await auth_client.post(
        "/api/auth/change-password",
        headers={"Authorization": "Bearer invalid"},
        json=request,
    )

    assert wrong_current.status_code == 400
    assert mismatch.status_code == 400
    assert same.status_code == 400
    assert no_token.status_code == 401
    assert invalid_token.status_code == 401
