"""First admin account: rules in AuthService and the `create_admin` command (issue #137)."""

import asyncio
import getpass
import io
import sys

import pytest
from pydantic import ValidationError

from app.core.security import hash_password
from app.modules.auth import create_admin
from app.modules.auth import service as auth_service
from app.modules.auth.models import User
from app.modules.auth.repository import UserRepository
from app.modules.auth.schemas import FirstAdmin
from app.modules.auth.service import AuthService, FirstAdminError

from .conftest import fetch_all

USERS = "SELECT id, username, password FROM users ORDER BY username"
GRANTS = "SELECT user_id, role_name FROM user_roles ORDER BY user_id, role_name"
PASSWORD = "Str0ng!pass"


async def create(factory, username: str = "chu-shop", password: str = PASSWORD) -> bool:
    async with factory() as session:
        data = FirstAdmin(username=username, password=password)
        return await AuthService(session).create_first_admin(data)


async def add_customer(factory, username: str) -> None:
    async with factory() as session:
        repository = UserRepository(session)
        user = User(username=username, password=hash_password(PASSWORD))
        await repository.insert(user)
        await repository.grant_role(user.id, "customer")
        await session.commit()


async def snapshot(factory) -> tuple[list[tuple], list[tuple]]:
    return await fetch_all(factory, USERS), await fetch_all(factory, GRANTS)


async def login(client, username: str, password: str):
    return await client.post("/api/auth/login", json={"username": username, "password": password})


def bearer(response) -> dict[str, str]:
    return {"Authorization": f"Bearer {response.json()['data']['access_token']}"}


async def test_creates_an_admin_that_can_log_in(client, session_factory):
    assert await create(session_factory) is True

    res = await login(client, "chu-shop", PASSWORD)
    assert res.status_code == 200
    headers = bearer(res)
    assert (await client.get("/api/admin/kb-documents", headers=headers)).status_code == 200
    assert (await client.get("/api/auth/me", headers=headers)).json()["roles"] == ["admin"]

    await add_customer(session_factory, "khach")
    customer = bearer(await login(client, "khach", PASSWORD))
    assert (await client.get("/api/admin/kb-documents", headers=customer)).status_code == 403


async def test_second_run_changes_nothing(client, session_factory):
    await create(session_factory)
    before = await snapshot(session_factory)

    assert await create(session_factory, password="0ther!Pass") is False

    assert await snapshot(session_factory) == before
    assert len(before[0]) == 1 and len(before[1]) == 1
    assert (await login(client, "chu-shop", PASSWORD)).status_code == 200
    assert (await login(client, "chu-shop", "0ther!Pass")).status_code == 401


async def test_refuses_when_another_admin_exists(client, session_factory):
    await create(session_factory)
    before = await snapshot(session_factory)

    with pytest.raises(FirstAdminError):
        await create(session_factory, "nguoi-khac")

    assert await snapshot(session_factory) == before


async def test_never_promotes_a_customer(client, session_factory):
    await add_customer(session_factory, "chu-shop")
    before = await snapshot(session_factory)

    with pytest.raises(FirstAdminError):
        await create(session_factory, password="0ther!Pass")

    assert await snapshot(session_factory) == before


async def test_missing_admin_role_mentions_the_migration(client, session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "ADMIN_ROLE", "no-such-role")

    with pytest.raises(FirstAdminError, match="alembic upgrade head"):
        await create(session_factory)

    assert await snapshot(session_factory) == ([], [])


@pytest.mark.parametrize("attempt", range(5))
@pytest.mark.parametrize("second", ["chu-shop", "nguoi-khac"], ids=["same-name", "other-name"])
async def test_parallel_runs_create_one_admin(client, session_factory, second, attempt):
    results = await asyncio.gather(
        create(session_factory, "chu-shop"),
        create(session_factory, second),
        return_exceptions=True,
    )

    users, grants = await snapshot(session_factory)
    assert len(users) == 1 and len(grants) == 1
    winners = [r for r in results if r is True]
    losers = [r for r in results if r is not True]
    assert len(winners) == 1 and len(losers) == 1
    if second == "chu-shop":
        assert losers[0] is False
    else:
        assert isinstance(losers[0], FirstAdminError)


async def test_username_registered_meanwhile(client, session_factory, monkeypatch):
    await add_customer(session_factory, "chu-shop")
    before = await snapshot(session_factory)

    async def not_found(*_):
        return None

    monkeypatch.setattr(UserRepository, "get_by_username", not_found)

    with pytest.raises(FirstAdminError):
        await create(session_factory)

    assert await snapshot(session_factory) == before


@pytest.mark.parametrize(
    "password",
    ["Aa1!aaa", "alllowercase1!", "NoDigits!!", "NoSymbol123", "é" * 40 + "Aa1!"],
    ids=["too-short", "no-upper", "no-digit", "no-symbol", "over-72-bytes"],
)
def test_weak_password_is_rejected(password):
    with pytest.raises(ValidationError):
        FirstAdmin(username="chu-shop", password=password)


class Terminal(io.StringIO):
    def isatty(self) -> bool:
        return True


async def command(monkeypatch, stdin: str = "", username: str = "chu-shop") -> int:
    """`main` runs its own event loop, so it goes to a thread."""
    monkeypatch.setattr(sys, "stdin", io.StringIO(stdin))
    return await asyncio.to_thread(create_admin.main, ["--username", username])


async def test_command_twice(client, session_factory, monkeypatch):
    assert await command(monkeypatch, "Str0ng!pass\r\n") == 0
    assert await command(monkeypatch, "Str0ng!pass\r\n") == 0

    users, grants = await snapshot(session_factory)
    assert len(users) == 1 and len(grants) == 1
    assert (await login(client, "chu-shop", PASSWORD)).status_code == 200


@pytest.mark.parametrize(
    ("answers", "code"),
    [((PASSWORD, PASSWORD), 0), ((PASSWORD, "0ther!Pass"), 1)],
    ids=["match", "mismatch"],
)
async def test_prompt_is_used_on_a_terminal(client, session_factory, monkeypatch, answers, code):
    typed = iter(answers)
    monkeypatch.setattr(sys, "stdin", Terminal())
    monkeypatch.setattr(getpass, "getpass", lambda *_: next(typed))

    assert await asyncio.to_thread(create_admin.main, ["--username", "chu-shop"]) == code

    users, _ = await snapshot(session_factory)
    assert len(users) == (1 if code == 0 else 0)


async def test_refusals_exit_1(client, session_factory, monkeypatch):
    await add_customer(session_factory, "khach")
    assert await command(monkeypatch, PASSWORD, username="khach") == 1
    assert await command(monkeypatch, "weak") == 1
    await create(session_factory)
    before = await snapshot(session_factory)

    assert await command(monkeypatch, PASSWORD, username="nguoi-khac") == 1

    assert await snapshot(session_factory) == before


async def test_password_is_never_printed(client, session_factory, monkeypatch, capsys):
    secrets = ["weaksecret", PASSWORD, "0ther!Pass", "Th1rd!Pass"]
    await add_customer(session_factory, "khach")

    assert await command(monkeypatch, "weaksecret") == 1
    assert await command(monkeypatch, PASSWORD) == 0
    assert await command(monkeypatch, "0ther!Pass") == 0
    assert await command(monkeypatch, "Th1rd!Pass", username="khach") == 1

    printed = "".join(capsys.readouterr())
    assert "chu-shop" in printed
    assert "$2b$" not in printed
    for secret in secrets:
        assert secret not in printed


def test_there_is_no_password_option():
    with pytest.raises(SystemExit) as exit_info:
        create_admin.main(["--username", "chu-shop", "--password", "x"])

    assert exit_info.value.code == 2
