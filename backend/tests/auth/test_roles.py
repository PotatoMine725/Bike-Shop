"""Role of new accounts and the `roles` field of GET /api/auth/me (issue #137)."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.modules.auth import service as auth_service
from app.modules.auth.facebook import FacebookIdentity
from app.modules.auth.google import GoogleIdentity
from app.modules.auth.schemas import RegisterRequest

from .conftest import fetch_all

REGISTER = {
    "username": "baopham",
    "password": "StrongPass1!",
    "first_name": "Bao",
    "last_name": "Pham",
    "dob": "2003-01-01",
}
LOGIN = {"username": "baopham", "password": "StrongPass1!"}


async def register_and_login(client) -> dict[str, str]:
    assert (await client.post("/api/auth/register", json=REGISTER)).status_code == 201
    res = await client.post("/api/auth/login", json=LOGIN)
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['data']['access_token']}"}


async def test_registered_account_is_a_customer(client):
    headers = await register_and_login(client)

    me = (await client.get("/api/auth/me", headers=headers)).json()

    assert me["roles"] == ["customer"]
    assert set(me) == {"id", "username", "email", "first_name", "last_name", "dob", "roles"}


@pytest.mark.parametrize("provider", ["google", "facebook"])
async def test_social_account_is_a_customer(client, session_factory, monkeypatch, provider):
    if provider == "google":
        identity = GoogleIdentity("g-1", "an@example.com", "An", "Nguyen")
        monkeypatch.setattr(auth_service, "verify_google_id_token", lambda *_: identity)
        url, body = "/api/auth/google", {"id_token": "t"}
    else:

        async def verify(*_):
            return FacebookIdentity("f-1", "an@example.com", "An", "Nguyen")

        monkeypatch.setattr(auth_service, "verify_facebook_access_token", verify)
        url, body = "/api/auth/facebook", {"access_token": "t"}

    first = await client.post(url, json=body)
    second = await client.post(url, json=body)

    assert first.status_code == 200 and second.status_code == 200
    user_id = first.json()["data"]["user"]["id"]
    assert second.json()["data"]["user"]["id"] == user_id
    assert await fetch_all(session_factory, "SELECT user_id, role_name FROM user_roles") == [
        (user_id, "customer")
    ]
    headers = {"Authorization": f"Bearer {second.json()['data']['access_token']}"}
    assert (await client.get("/api/auth/me", headers=headers)).json()["roles"] == ["customer"]


async def test_missing_role_is_not_reported_as_taken_username(client, session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "CUSTOMER_ROLE", "no-such-role")

    async with session_factory() as session:
        with pytest.raises(IntegrityError):
            await auth_service.AuthService(session).register(RegisterRequest(**REGISTER))

    assert await fetch_all(session_factory, "SELECT id FROM users") == []


async def test_me_reads_roles_from_the_database(client, session_factory):
    headers = await register_and_login(client)

    async with session_factory() as session:
        await session.execute(
            text("INSERT INTO user_roles (user_id, role_name) SELECT id, 'admin' FROM users")
        )
        await session.commit()
    me = await client.get("/api/auth/me", headers=headers)
    assert me.json()["roles"] == ["admin", "customer"]

    async with session_factory() as session:
        await session.execute(text("DELETE FROM user_roles"))
        await session.commit()
    me = await client.get("/api/auth/me", headers=headers)
    assert me.json()["roles"] == []


async def test_login_and_register_do_not_return_roles(client):
    registered = await client.post("/api/auth/register", json=REGISTER)
    logged_in = await client.post("/api/auth/login", json=LOGIN)

    assert "roles" not in registered.json()["data"]
    assert "roles" not in logged_in.json()["data"]["user"]
