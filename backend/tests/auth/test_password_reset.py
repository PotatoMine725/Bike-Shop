import hashlib
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import hash_password, verify_password
from app.main import app
from app.modules.auth import notify
from app.modules.auth.models import PasswordResetToken, User
from app.modules.chatbot.ratelimit import RateLimiter

pytestmark = pytest.mark.asyncio


async def _create_user(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    username: str = "resetuser",
    email: str | None = "reset@example.com",
    password: str = "OldPassword1!",
) -> User:
    async with session_factory() as session:
        user = User(
            username=username,
            email=email,
            password=hash_password(password),
            first_name="An",
            last_name="Nguyen",
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user


async def test_forgot_password_same_response_for_existing_and_missing_email(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(
        notify,
        "enqueue_password_reset_email",
        lambda user_id, email, token: sent.append((user_id, email, token)),
    )

    user = await _create_user(session_factory, email="an.nguyen@example.com")

    r_exist = await client.post(
        "/api/auth/forgot-password", json={"email": "an.nguyen@example.com"}
    )
    r_missing = await client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})

    assert r_exist.status_code == 200
    assert r_missing.status_code == 200
    assert r_exist.json() == r_missing.json()
    assert len(sent) == 1
    assert sent[0][0] == user.id
    assert sent[0][1] == "an.nguyen@example.com"

    raw_token = sent[0][2]
    async with session_factory() as session:
        rows = (
            await session.scalars(
                select(PasswordResetToken).where(PasswordResetToken.user_id == user.id)
            )
        ).all()
    assert len(rows) == 1
    assert rows[0].token_hash == hashlib.sha256(raw_token.encode()).hexdigest()
    assert rows[0].token_hash != raw_token
    assert rows[0].used_at is None
    delta = rows[0].expiry_time - datetime.now(UTC)
    assert timedelta(minutes=29) < delta <= timedelta(minutes=30, seconds=5)


async def test_forgot_password_invalidates_previous_token(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[str] = []
    monkeypatch.setattr(
        notify,
        "enqueue_password_reset_email",
        lambda _uid, _email, token: sent.append(token),
    )
    await _create_user(session_factory, email="multi@example.com")

    await client.post("/api/auth/forgot-password", json={"email": "multi@example.com"})
    await client.post("/api/auth/forgot-password", json={"email": "multi@example.com"})
    assert len(sent) == 2

    # First token must be invalidated
    r_old = await client.post(
        "/api/auth/reset-password",
        json={
            "token": sent[0],
            "new_password": "NewPassword1!",
            "confirm_password": "NewPassword1!",
        },
    )
    assert r_old.status_code == 400
    assert r_old.json()["code"] == "invalid_reset_token"

    # Second token still works
    r_new = await client.post(
        "/api/auth/reset-password",
        json={
            "token": sent[1],
            "new_password": "NewPassword1!",
            "confirm_password": "NewPassword1!",
        },
    )
    assert r_new.status_code == 200


async def test_forgot_password_rate_limit(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(notify, "enqueue_password_reset_email", lambda *_args: None)
    monkeypatch.setattr(
        app.state,
        "rate_limiter",
        RateLimiter(None, per_min=10, per_hour=100, sessions_per_hour=10),
        raising=False,
    )

    for _ in range(5):
        r = await client.post("/api/auth/forgot-password", json={"email": "rl@example.com"})
        assert r.status_code == 200

    r_limited = await client.post("/api/auth/forgot-password", json={"email": "rl@example.com"})
    assert r_limited.status_code == 429
    assert r_limited.json()["code"] == "rate_limited"


async def test_reset_password_success_marks_used_and_updates_password(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[str] = []
    monkeypatch.setattr(
        notify,
        "enqueue_password_reset_email",
        lambda _uid, _email, token: sent.append(token),
    )
    user = await _create_user(session_factory, username="okuser", email="ok@example.com")

    await client.post("/api/auth/forgot-password", json={"email": "ok@example.com"})
    token = sent[0]

    r = await client.post(
        "/api/auth/reset-password",
        json={
            "token": token,
            "new_password": "NewPassword1!",
            "confirm_password": "NewPassword1!",
        },
    )
    assert r.status_code == 200

    async with session_factory() as session:
        updated_user = await session.get(User, user.id)
        row = await session.scalar(
            select(PasswordResetToken).where(
                PasswordResetToken.token_hash == hashlib.sha256(token.encode()).hexdigest()
            )
        )
    assert updated_user is not None
    assert updated_user.password is not None
    assert verify_password("NewPassword1!", updated_user.password)
    assert row is not None and row.used_at is not None

    # Reusing the same token fails with 400
    r_reuse = await client.post(
        "/api/auth/reset-password",
        json={
            "token": token,
            "new_password": "AnotherPassword1!",
            "confirm_password": "AnotherPassword1!",
        },
    )
    assert r_reuse.status_code == 400
    assert r_reuse.json()["code"] == "invalid_reset_token"


async def test_reset_password_invalid_or_expired_token_returns_same_400_code(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    user = await _create_user(session_factory, username="expuser", email="exp@example.com")
    expired_raw = "expired-token-value"
    async with session_factory() as session:
        session.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hashlib.sha256(expired_raw.encode()).hexdigest(),
                expiry_time=datetime.now(UTC) - timedelta(minutes=1),
            )
        )
        await session.commit()

    r_wrong = await client.post(
        "/api/auth/reset-password",
        json={
            "token": "nonexistent-token",
            "new_password": "NewPassword1!",
            "confirm_password": "NewPassword1!",
        },
    )
    r_expired = await client.post(
        "/api/auth/reset-password",
        json={
            "token": expired_raw,
            "new_password": "NewPassword1!",
            "confirm_password": "NewPassword1!",
        },
    )
    assert r_wrong.status_code == 400
    assert r_expired.status_code == 400
    assert r_wrong.json()["code"] == r_expired.json()["code"] == "invalid_reset_token"


async def test_reset_password_validation_errors_return_422(client: AsyncClient) -> None:
    r_weak = await client.post(
        "/api/auth/reset-password",
        json={
            "token": "any-token",
            "new_password": "weak",
            "confirm_password": "weak",
        },
    )
    assert r_weak.status_code == 422

    r_mismatch = await client.post(
        "/api/auth/reset-password",
        json={
            "token": "any-token",
            "new_password": "NewPassword1!",
            "confirm_password": "DifferentPassword1!",
        },
    )
    assert r_mismatch.status_code == 422
