"""The verification mail task: real database and Redis, a fake mail service."""

import asyncio
import inspect
import logging

import pytest
import redis
from sqlalchemy.exc import OperationalError

from app.core.config import get_settings
from app.modules.notifications.email_service import EmailError
from app.workers import email_tasks
from app.workers.celery_app import celery_app
from tests.notifications.test_email_task import FakeService
from tests.orders.conftest import make_user

EMAIL = "an.nguyen@example.com"
TOKEN = "tok_EN-123-secret"


@pytest.fixture
def store():
    with redis.Redis.from_url(get_settings().redis_url) as client:
        for key in client.scan_iter("mail:verify:*"):
            client.delete(key)
        yield client


@pytest.fixture
def outbox(monkeypatch, store) -> FakeService:
    service = FakeService()
    monkeypatch.setattr(email_tasks, "get_email_service", lambda _settings: service)
    return service


async def _run(user_id: str, token: str = TOKEN):
    # The parameter names `auth.notify` sends. In a thread: the task runs its own event loop.
    kwargs = {"user_id": user_id, "email": EMAIL, "token": token}
    return await asyncio.to_thread(
        lambda: email_tasks.send_verification_email_task.apply(kwargs=kwargs)
    )


def _temporary() -> EmailError:
    return EmailError("SMTPDataError", 451, True)


def _permanent() -> EmailError:
    return EmailError("SMTPRecipientsRefused", 550, False)


def test_task_matches_the_contract():
    celery_app.loader.import_default_modules()

    task = celery_app.tasks["notifications.send_verification_email"]

    assert task.ignore_result is True
    assert list(inspect.signature(task.run).parameters) == ["user_id", "email", "token"]


async def test_sends_once_per_token(session_factory, outbox):
    user_id = await make_user(session_factory)

    results = [await _run(user_id), await _run(user_id), await _run(user_id, "another")]

    assert [r.result for r in results] == ["sent", "duplicate", "sent"]
    assert [m.to for m in outbox.sent] == [EMAIL, EMAIL]


async def test_temporary_error_is_retried(session_factory, outbox):
    user_id = await make_user(session_factory)
    outbox.errors = [_temporary(), _temporary()]

    await _run(user_id)

    assert outbox.calls == 3 and len(outbox.sent) == 1


async def test_permanent_error_is_not_retried(session_factory, outbox):
    user_id = await make_user(session_factory)
    outbox.errors = [_permanent()]

    result = await _run(user_id)

    assert result.result == "failed" and outbox.calls == 1


async def test_missing_account_is_skipped(session_factory, outbox):
    result = await _run("nope")

    assert result.result == "skipped" and outbox.calls == 0


async def test_not_configured(monkeypatch, caplog):
    async def read_db(*_args):
        raise AssertionError("the database must not be read")

    monkeypatch.setattr(email_tasks, "get_email_service", lambda _settings: None)
    monkeypatch.setattr(email_tasks, "_build", read_db)

    result = await _run("u-1")

    assert result.result == "not_configured"
    [record] = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert "u-1" in record.getMessage()


async def test_nothing_personal_leaks(session_factory, outbox, store, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    user_id = await make_user(session_factory)

    results = [await _run(user_id), await _run(user_id)]
    outbox.error = _permanent()
    results.append(await _run(user_id, f"{TOKEN}-2"))
    outbox.error = _temporary()
    results.append(await _run(user_id, f"{TOKEN}-3"))

    async def broken(*_args):
        raise OperationalError("SELECT 1", {"email": EMAIL, "token": TOKEN}, Exception(EMAIL))

    monkeypatch.setattr(email_tasks, "_build", broken)
    results.append(await _run(user_id))

    assert [r.state for r in results[-2:]] == ["FAILURE", "FAILURE"]
    seen = [caplog.text] + [f"{r.result} {r.traceback}" for r in results]
    for secret in (EMAIL, TOKEN):
        assert not any(secret in text for text in seen)


async def test_no_token_in_redis_after_sending(session_factory, outbox, store):
    user_id = await make_user(session_factory)

    await _run(user_id)

    [key] = store.keys("mail:verify:*")
    held = (key + store.get(key)).decode()
    assert TOKEN not in held and EMAIL not in held
