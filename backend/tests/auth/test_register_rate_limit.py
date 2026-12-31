"""Limits on POST /api/auth/register, which mails a link to any address typed in (issue #228)."""

from app.core.config import Settings
from app.main import app
from app.modules.auth.ratelimit import RegistrationLimiter
from app.modules.chatbot.ratelimit import RateLimiter
from tests.chatbot.conftest import redis_client  # noqa: F401
from tests.chatbot.test_ratelimit import DownRedis

from .conftest import fetch_all
from .test_email_verification import EMAIL, mails, registration  # noqa: F401

TOO_MANY = {
    "code": "rate_limited",
    "message": "Bạn đăng ký quá nhiều lần. Vui lòng thử lại sau.",
}


def limits(redis=None, ip=30, email=5, mails=120) -> None:  # noqa: F811
    app.state.registration_limiter = RegistrationLimiter(
        RateLimiter(redis, per_min=20, per_hour=60, sessions_per_hour=10),
        per_ip_hour=ip,
        per_email_day=email,
        mails_per_day=mails,
    )


async def post(client, username: str = "baopham", ip: str | None = None, **extra):
    headers = {"X-Forwarded-For": ip} if ip else {}
    body = registration(username, **extra)
    return await client.post("/api/auth/register", json=body, headers=headers)


async def usernames(factory) -> set[str]:
    return {name for (name,) in await fetch_all(factory, "SELECT username FROM users")}


def test_default_limits():
    settings = Settings(_env_file=None)

    assert settings.register_rate_per_hour == 30
    assert settings.register_email_per_day == 5
    assert settings.verification_mail_per_day == 120


async def test_ip_over_the_limit_gets_429(client, session_factory, mails):  # noqa: F811
    limits(ip=2)
    for name in ("one", "two"):
        assert (await post(client, name, email=f"{name}@example.com")).status_code == 201

    res = await post(client, "three", email="three@example.com")

    assert (res.status_code, res.json()) == (429, TOO_MANY)
    assert 1 <= int(res.headers["Retry-After"]) <= 3600
    assert await usernames(session_factory) == {"one", "two"}
    assert len(mails) == 2


async def test_each_forwarded_ip_has_its_own_count(client):
    limits(ip=1)
    assert (await post(client, "one", ip="1.1.1.1")).status_code == 201
    assert (await post(client, "two", ip="1.1.1.1")).status_code == 429

    assert (await post(client, "two", ip="2.2.2.2")).status_code == 201


async def test_email_over_the_limit_gets_429_from_any_ip(client, mails):  # noqa: F811
    limits(email=2)
    assert (await post(client, "one", ip="1.1.1.1", email=EMAIL)).status_code == 201
    assert (await post(client, "two", ip="2.2.2.2", email=EMAIL.upper())).status_code == 201

    res = await post(client, "three", ip="3.3.3.3", email=" Bao@Example.com ")

    assert (res.status_code, res.json()) == (429, TOO_MANY)
    assert int(res.headers["Retry-After"]) > 3600


async def test_another_email_still_registers(client, mails):  # noqa: F811
    limits(email=1)
    assert (await post(client, "one", email=EMAIL)).status_code == 201
    assert (await post(client, "two", email=EMAIL)).status_code == 429

    assert (await post(client, "two", email="other@example.com")).status_code == 201


async def test_a_taken_username_gives_the_email_slot_back(client, mails):  # noqa: F811
    limits(email=1)
    assert (await post(client, "taken")).status_code == 201
    for _ in range(2):
        assert (await post(client, "taken", email=EMAIL)).status_code == 409

    assert (await post(client, "fresh", email=EMAIL)).status_code == 201


async def test_a_taken_username_still_counts_for_the_ip(client):
    limits(ip=2)
    assert (await post(client, "taken")).status_code == 201
    assert (await post(client, "taken")).status_code == 409

    assert (await post(client, "fresh")).status_code == 429


async def test_invalid_body_is_not_counted(client):
    limits(ip=1)
    assert (await post(client, email="not-an-address")).status_code == 422

    assert (await post(client)).status_code == 201


async def test_register_without_email_only_counts_the_ip(client):
    limits(ip=2, email=1)

    assert (await post(client, "one")).status_code == 201
    assert (await post(client, "two")).status_code == 201


async def test_redis_never_holds_the_address(client, redis_client, mails):  # noqa: F811
    limits(redis=redis_client)

    assert (await post(client, email=EMAIL)).status_code == 201

    keys = await redis_client.keys("*")
    assert any(key.startswith(b"auth:rl:email:") for key in keys)
    assert not any(b"bao" in key or b"@" in key for key in keys)


async def test_limits_hold_when_redis_is_down(client):
    limits(redis=DownRedis(), ip=1)

    assert (await post(client, "one")).status_code == 201
    assert (await post(client, "two")).status_code == 429


def warnings_of(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.levelname == "WARNING"]


async def test_over_the_daily_mail_cap_the_account_is_created_without_a_mail(
    client,
    session_factory,
    mails,  # noqa: F811
    caplog,
):
    limits(mails=1)
    assert (await post(client, "one", email="one@example.com")).status_code == 201

    res = await post(client, "two", email="two@example.com")

    assert res.status_code == 201
    assert len(mails) == 1
    assert await usernames(session_factory) == {"one", "two"}
    [warning] = warnings_of(caplog)
    assert res.json()["data"]["id"] in warning
    assert "@" not in warning


async def test_registering_without_email_ignores_the_mail_cap(client, mails, caplog):  # noqa: F811
    limits(mails=1)
    assert (await post(client, "one", email=EMAIL)).status_code == 201

    assert (await post(client, "two")).status_code == 201

    assert warnings_of(caplog) == []


async def test_a_failed_registration_uses_no_mail(client, mails):  # noqa: F811
    limits(mails=1)
    assert (await post(client, "taken")).status_code == 201
    assert (await post(client, "taken", email=EMAIL)).status_code == 409

    assert (await post(client, "fresh", email=EMAIL)).status_code == 201

    assert len(mails) == 1
