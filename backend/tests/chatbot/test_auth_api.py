import asyncio
import datetime
import uuid

import httpx
import jwt
import pytest
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.db.session import get_session
from app.main import app
from app.modules.auth import service as auth_service
from app.modules.auth.facebook import FacebookIdentity, FacebookTokenError
from app.modules.auth.google import GoogleIdentity, GoogleTokenError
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
    "password": "StrongPass1!",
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
    assert "/api/auth/google" in paths
    assert "/api/auth/facebook" in paths
    assert "security" not in paths["/api/auth/google"]["post"]
    assert "security" not in paths["/api/auth/facebook"]["post"]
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
        json={"username": "baopham", "password": "StrongPass1!"},
    )
    assert login.status_code == 200
    token = login.json()["data"]["access_token"]
    claims = jwt.decode(token, options={"verify_signature": False})
    assert claims["sub"] == data["id"]
    assert claims["user_id"] == data["id"]
    assert claims["username"] == data["username"]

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


def mock_google_verification(monkeypatch, identity: GoogleIdentity) -> list[str]:
    client_ids: list[str] = []

    def verify(token: str, client_id: str) -> GoogleIdentity:
        assert token == "mock-google-id-token"
        client_ids.append(client_id)
        return identity

    monkeypatch.setattr(
        auth_service,
        "get_settings",
        lambda: type("TestSettings", (), {"google_client_id": "test-google-client-id"})(),
    )
    monkeypatch.setattr(auth_service, "verify_google_id_token", verify)
    return client_ids


async def test_google_login_creates_google_only_user_and_internal_jwt(
    auth_client, session_factory, monkeypatch
):
    client_ids = mock_google_verification(
        monkeypatch,
        GoogleIdentity(
            subject="google-sub-123",
            email="Bao@Example.com",
            first_name="Thai Bao",
            last_name="Pham",
        ),
    )
    response = await auth_client.post("/api/auth/google", json={"id_token": "mock-google-id-token"})

    assert response.status_code == 200
    result = response.json()
    assert result["message"] == "Google login successfully"
    assert result["data"]["user"]["email"] == "bao@example.com"
    assert client_ids == ["test-google-client-id"]
    claims = jwt.decode(result["data"]["access_token"], options={"verify_signature": False})
    assert claims["sub"] == result["data"]["user"]["id"]
    assert claims["user_id"] == result["data"]["user"]["id"]
    assert claims["username"] == result["data"]["user"]["username"]
    assert claims["jti"]

    async with session_factory() as session:
        user = await session.get(User, claims["sub"])
        assert user is not None
        assert user.email == "bao@example.com"
        assert user.google_sub == "google-sub-123"
        assert user.password is None
        assert verify_password("anything", user.password) is False

    password_login = await auth_client.post(
        "/api/auth/login",
        json={"username": result["data"]["user"]["username"], "password": "anything"},
    )
    assert password_login.status_code == 401

    me = await auth_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {result['data']['access_token']}"},
    )
    assert me.status_code == 200


async def test_google_login_reuses_existing_google_user_without_duplicates(
    auth_client, session_factory, monkeypatch
):
    mock_google_verification(
        monkeypatch,
        GoogleIdentity(
            subject="google-sub-repeat",
            email="repeat@example.com",
            first_name="Repeat",
            last_name="User",
        ),
    )
    request = {"id_token": "mock-google-id-token"}
    first = await auth_client.post("/api/auth/google", json=request)
    second = await auth_client.post("/api/auth/google", json=request)

    assert first.status_code == second.status_code == 200
    assert first.json()["data"]["user"]["id"] == second.json()["data"]["user"]["id"]
    async with session_factory() as session:
        users = list(await session.scalars(select(User)))
        assert len(users) == 1


async def test_concurrent_google_logins_create_only_one_user(
    auth_client, session_factory, monkeypatch
):
    mock_google_verification(
        monkeypatch,
        GoogleIdentity(
            subject="google-sub-concurrent",
            email="concurrent@example.com",
            first_name="Concurrent",
            last_name="User",
        ),
    )
    request = {"id_token": "mock-google-id-token"}
    first, second = await asyncio.gather(
        auth_client.post("/api/auth/google", json=request),
        auth_client.post("/api/auth/google", json=request),
    )

    assert first.status_code == second.status_code == 200
    assert first.json()["data"]["user"]["id"] == second.json()["data"]["user"]["id"]
    async with session_factory() as session:
        users = list(await session.scalars(select(User)))
        assert len(users) == 1


async def test_google_login_does_not_auto_link_existing_email(
    auth_client, session_factory, monkeypatch
):
    existing = User(
        id=str(uuid.uuid4()),
        username="existing-user",
        email="existing@example.com",
        password=hash_password("ExistingPassword123!"),
    )
    async with session_factory() as session:
        session.add(existing)
        await session.commit()

    mock_google_verification(
        monkeypatch,
        GoogleIdentity(
            subject="unlinked-google-sub",
            email="existing@example.com",
            first_name="Google",
            last_name="User",
        ),
    )
    response = await auth_client.post("/api/auth/google", json={"id_token": "mock-google-id-token"})

    assert response.status_code == 409
    async with session_factory() as session:
        user = await session.get(User, existing.id)
        assert user is not None
        assert user.google_sub is None


async def test_google_login_rejects_invalid_or_unverified_identity(auth_client, monkeypatch):
    missing_token = await auth_client.post("/api/auth/google", json={})
    assert missing_token.status_code == 422

    def reject_token(token: str, client_id: str) -> GoogleIdentity:
        raise GoogleTokenError

    mock_google_verification(
        monkeypatch,
        GoogleIdentity(
            subject="not-used",
            email="unverified@example.com",
            first_name=None,
            last_name=None,
        ),
    )
    monkeypatch.setattr(auth_service, "verify_google_id_token", reject_token)
    response = await auth_client.post("/api/auth/google", json={"id_token": "mock-google-id-token"})

    assert response.status_code == 401


def mock_facebook_verification(
    monkeypatch, identity: FacebookIdentity
) -> list[tuple[str, str, str]]:
    config = type(
        "TestSettings",
        (),
        {
            "facebook_app_id": "test-facebook-app-id",
            "facebook_app_secret": "test-facebook-app-secret",
        },
    )()
    calls: list[tuple[str, str, str]] = []

    async def verify(token: str, app_id: str, app_secret: str) -> FacebookIdentity:
        calls.append((token, app_id, app_secret))
        return identity

    monkeypatch.setattr(auth_service, "get_settings", lambda: config)
    monkeypatch.setattr(auth_service, "verify_facebook_access_token", verify)
    return calls


async def test_facebook_login_creates_user_and_internal_jwt(
    auth_client, session_factory, monkeypatch
):
    calls = mock_facebook_verification(
        monkeypatch,
        FacebookIdentity(
            subject="facebook-user-123",
            email="Bao@Example.com",
            first_name="Thai",
            last_name="Bao Pham",
        ),
    )
    response = await auth_client.post(
        "/api/auth/facebook", json={"access_token": "mock-facebook-access-token"}
    )

    assert response.status_code == 200
    result = response.json()
    user_data = result["data"]["user"]
    assert result["message"] == "Facebook login successfully"
    assert user_data["email"] == "bao@example.com"
    assert calls == [
        (
            "mock-facebook-access-token",
            "test-facebook-app-id",
            "test-facebook-app-secret",
        )
    ]
    claims = jwt.decode(result["data"]["access_token"], options={"verify_signature": False})
    assert claims["sub"] == user_data["id"]
    assert claims["user_id"] == user_data["id"]
    assert claims["username"] == user_data["username"]
    assert claims["jti"]

    async with session_factory() as session:
        user = await session.get(User, claims["sub"])
        assert user is not None
        assert user.facebook_id == "facebook-user-123"
        assert user.password is None
        assert verify_password("anything", user.password) is False

    me = await auth_client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {result['data']['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["id"] == user_data["id"]


async def test_facebook_login_reuses_existing_linked_user(
    auth_client, session_factory, monkeypatch
):
    mock_facebook_verification(
        monkeypatch,
        FacebookIdentity("facebook-repeat", "repeat@example.com", "Repeat", "User"),
    )
    payload = {"access_token": "mock-facebook-access-token"}

    first = await auth_client.post("/api/auth/facebook", json=payload)
    second = await auth_client.post("/api/auth/facebook", json=payload)

    assert first.status_code == second.status_code == 200
    assert first.json()["data"]["user"]["id"] == second.json()["data"]["user"]["id"]
    async with session_factory() as session:
        users = list(await session.scalars(select(User)))
        assert len(users) == 1


async def test_facebook_login_allows_missing_email(auth_client, session_factory, monkeypatch):
    mock_facebook_verification(
        monkeypatch,
        FacebookIdentity("facebook-no-email", None, "No", "Email"),
    )
    response = await auth_client.post(
        "/api/auth/facebook", json={"access_token": "mock-facebook-access-token"}
    )

    assert response.status_code == 200
    assert response.json()["data"]["user"]["email"] is None
    async with session_factory() as session:
        user = await session.get(User, response.json()["data"]["user"]["id"])
        assert user is not None
        assert user.facebook_id == "facebook-no-email"
        assert user.email is None


async def test_facebook_login_does_not_auto_link_existing_email(
    auth_client, session_factory, monkeypatch
):
    existing = User(
        id=str(uuid.uuid4()),
        username="existing-facebook-email",
        email="existing@example.com",
        password=hash_password("ExistingPassword123!"),
    )
    async with session_factory() as session:
        session.add(existing)
        await session.commit()

    mock_facebook_verification(
        monkeypatch,
        FacebookIdentity("facebook-unlinked", "existing@example.com", "Facebook", "User"),
    )
    response = await auth_client.post(
        "/api/auth/facebook", json={"access_token": "mock-facebook-access-token"}
    )

    assert response.status_code == 409
    async with session_factory() as session:
        user = await session.get(User, existing.id)
        assert user is not None
        assert user.facebook_id is None


async def test_facebook_login_returns_unauthorized_for_invalid_token(auth_client, monkeypatch):
    mock_facebook_verification(
        monkeypatch,
        FacebookIdentity("unused", None, None, None),
    )

    async def reject_token(token: str, app_id: str, app_secret: str) -> FacebookIdentity:
        raise FacebookTokenError

    monkeypatch.setattr(auth_service, "verify_facebook_access_token", reject_token)
    response = await auth_client.post(
        "/api/auth/facebook", json={"access_token": "invalid-facebook-access-token"}
    )

    assert response.status_code == 401


async def test_facebook_login_requires_access_token(auth_client):
    assert (await auth_client.post("/api/auth/facebook", json={})).status_code == 422


async def test_google_token_verifier_uses_client_id_and_requires_verified_claims(monkeypatch):
    from app.modules.auth import google as google_auth

    observed_audiences: list[str] = []
    claims = {
        "iss": "https://accounts.google.com",
        "sub": "google-sub-verified",
        "email": "Verified@Example.com",
        "email_verified": True,
        "given_name": "Verified",
        "family_name": "Person",
    }

    def fake_verify(token, request, audience):
        observed_audiences.append(audience)
        return claims

    monkeypatch.setattr(google_auth.id_token, "verify_oauth2_token", fake_verify)
    identity = google_auth.verify_google_id_token("signed-token", "configured-client-id")
    assert identity.email == "verified@example.com"
    assert observed_audiences == ["configured-client-id"]

    claims["email_verified"] = False
    with pytest.raises(GoogleTokenError):
        google_auth.verify_google_id_token("signed-token", "configured-client-id")

    claims["email_verified"] = True
    claims["iss"] = "https://attacker.example"
    with pytest.raises(GoogleTokenError):
        google_auth.verify_google_id_token("signed-token", "configured-client-id")

    def reject_google_signature(token, request, audience):
        raise ValueError("Invalid signature, expiry, or audience")

    monkeypatch.setattr(google_auth.id_token, "verify_oauth2_token", reject_google_signature)
    with pytest.raises(GoogleTokenError):
        google_auth.verify_google_id_token("invalid-token", "configured-client-id")
