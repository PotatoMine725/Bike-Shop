"""Email at registration and POST /api/auth/verify-email (issue #195).

An address is only written to `users.email` once its owner proves they can read it: until then
it lives on the token, so a stranger cannot reserve someone else's address by registering it.
"""

import asyncio
import hashlib

import pytest
from sqlalchemy import text

from app.modules.auth import notify
from app.modules.auth import service as auth_service
from app.modules.auth.facebook import FacebookIdentity
from app.modules.auth.google import GoogleIdentity

from .conftest import fetch_all

EMAIL = "bao@example.com"


@pytest.fixture
def mails(monkeypatch) -> list[tuple[str, str, str]]:
    """(user_id, email, token) of every verification mail queued."""
    queued = []
    monkeypatch.setattr(
        notify, "enqueue_verification_email", lambda u, e, t: queued.append((u, e, t))
    )
    return queued


def registration(username: str = "baopham", **extra) -> dict[str, str]:
    return {
        "username": username,
        "password": "StrongPass1!",
        "first_name": "Bao",
        "last_name": "Pham",
        "dob": "2003-01-01",
        **extra,
    }


async def register(client, username: str = "baopham", **extra) -> str:
    res = await client.post("/api/auth/register", json=registration(username, **extra))
    assert res.status_code == 201, res.text
    return res.json()["data"]["id"]


async def verify(client, token: str):
    return await client.post("/api/auth/verify-email", json={"token": token})


async def email_of(factory, user_id: str) -> tuple:
    [row] = await fetch_all(
        factory, "SELECT email, email_verified_at FROM users WHERE id = :i", i=user_id
    )
    return row


async def test_register_without_email_queues_nothing(client, session_factory, mails):
    user_id = await register(client)

    assert mails == []
    assert await email_of(session_factory, user_id) == (None, None)
    assert await fetch_all(session_factory, "SELECT id FROM email_verification_tokens") == []


async def test_register_with_email_stores_only_the_token_hash(client, session_factory, mails):
    user_id = await register(client, email="  Bao@Example.COM ")

    [(queued_user, queued_email, token)] = mails
    assert (queued_user, queued_email) == (user_id, EMAIL)
    assert await email_of(session_factory, user_id) == (None, None)
    [(owner, email, token_hash, used_at, hours)] = await fetch_all(
        session_factory,
        "SELECT user_id, email, token_hash, used_at, "
        "round(extract(epoch FROM expiry_time - now()) / 3600) FROM email_verification_tokens",
    )
    assert (owner, email, used_at, hours) == (user_id, EMAIL, None, 24)
    assert token_hash == hashlib.sha256(token.encode()).hexdigest()


@pytest.mark.parametrize(
    "email",
    [
        "",
        "bao",
        "bao@example",
        "a b@example.com",
        "a@b.com\r\nBcc: x@y.com",
        "a\0@b.com",
        "a,b@example.com",
        "a;b@example.com",
        "a..b@example.com",
        ".a@example.com",
        "a@example..com",
        "a@example.com,",
        "bảo@example.com",
    ],
)
async def test_register_refuses_a_malformed_email(client, mails, email):
    res = await client.post("/api/auth/register", json=registration(email=email))

    assert res.status_code == 422
    assert mails == []


async def test_register_accepts_unusual_but_deliverable_email(client, mails):
    email = "o'brien+shop@mail.example-shop.com.vn"

    await register(client, email=email)

    assert [sent for _, sent, _ in mails] == [email]


async def test_verify_sets_the_email(client, session_factory, mails):
    user_id = await register(client, email=EMAIL)

    res = await verify(client, mails[0][2])

    assert res.status_code == 200
    email, verified_at = await email_of(session_factory, user_id)
    assert email == EMAIL and verified_at is not None


async def test_a_token_works_once(client, mails):
    await register(client, email=EMAIL)
    assert (await verify(client, mails[0][2])).status_code == 200

    res = await verify(client, mails[0][2])

    assert (res.status_code, res.json()["code"]) == (400, "token_used")


async def test_an_unknown_token_is_refused(client, mails):
    res = await verify(client, "no-such-token")

    assert (res.status_code, res.json()["code"]) == (400, "invalid_token")


async def test_an_expired_token_is_refused(client, session_factory, mails):
    user_id = await register(client, email=EMAIL)
    async with session_factory() as session:
        await session.execute(
            text("UPDATE email_verification_tokens SET expiry_time = now() - interval '1 second'")
        )
        await session.commit()

    res = await verify(client, mails[0][2])

    assert (res.status_code, res.json()["code"]) == (400, "token_expired")
    assert await email_of(session_factory, user_id) == (None, None)


async def test_two_clicks_at_once_verify_only_once(client, mails):
    await register(client, email=EMAIL)

    results = await asyncio.gather(verify(client, mails[0][2]), verify(client, mails[0][2]))

    assert sorted(r.status_code for r in results) == [200, 400]


async def test_register_refuses_an_email_already_verified(client, session_factory, mails):
    await register(client, email=EMAIL)
    await verify(client, mails[0][2])

    res = await client.post("/api/auth/register", json=registration("other", email=EMAIL))

    assert (res.status_code, res.json()["code"]) == (409, "email_taken")
    assert await fetch_all(session_factory, "SELECT username FROM users") == [("baopham",)]


async def test_the_first_to_verify_an_address_gets_it(client, session_factory, mails):
    await register(client, "first", email=EMAIL)
    loser = await register(client, "second", email=EMAIL)
    assert (await verify(client, mails[0][2])).status_code == 200

    res = await verify(client, mails[1][2])

    assert (res.status_code, res.json()["code"]) == (409, "email_taken")
    assert await email_of(session_factory, loser) == (None, None)


async def test_a_pending_email_does_not_block_its_owner_on_google(
    client, session_factory, monkeypatch, mails
):
    await register(client, "stranger", email=EMAIL)
    identity = GoogleIdentity("g-1", EMAIL, "Bao", "Pham")
    monkeypatch.setattr(auth_service, "verify_google_id_token", lambda *_: identity)

    res = await client.post("/api/auth/google", json={"id_token": "t"})

    assert res.status_code == 200
    email, verified_at = await email_of(session_factory, res.json()["data"]["user"]["id"])
    assert email == EMAIL and verified_at is not None


async def test_a_facebook_email_is_not_marked_verified(client, session_factory, monkeypatch):
    async def facebook(*_):
        return FacebookIdentity("f-1", EMAIL, "Bao", "Pham")

    monkeypatch.setattr(auth_service, "verify_facebook_access_token", facebook)

    res = await client.post("/api/auth/facebook", json={"access_token": "t"})

    assert await email_of(session_factory, res.json()["data"]["user"]["id"]) == (EMAIL, None)


async def test_register_succeeds_when_the_broker_is_down(client, monkeypatch):
    def broken(*_a, **_kw):
        raise ConnectionError("redis down")

    monkeypatch.setattr(notify.celery_app, "send_task", broken)

    await register(client, email=EMAIL)
