"""The Celery task: real database and Redis, a fake mail service."""

import asyncio
import logging
import threading

import pytest
import redis
from sqlalchemy import text

from app.core.config import get_settings
from app.modules.notifications.email_service import Email, EmailError
from app.workers import email_tasks
from app.workers.celery_app import celery_app
from tests.orders.conftest import ADDRESS, fetch_all, insert_order, make_user

EMAIL = "an.nguyen@example.com"


class FakeService:
    """Records the mails; raises the queued errors first, or `error` every time."""

    def __init__(self) -> None:
        self.sent: list[Email] = []
        self.calls = 0
        self.errors: list[EmailError] = []
        self.error: EmailError | None = None
        self.sending = threading.Event()
        self.release: threading.Event | None = None

    def send(self, email: Email) -> None:
        self.calls += 1
        self.sending.set()
        if self.release is not None:
            assert self.release.wait(30)
        if self.errors:
            raise self.errors.pop(0)
        if self.error is not None:
            raise self.error
        self.sent.append(email)


@pytest.fixture
def store():
    with redis.Redis.from_url(get_settings().redis_url) as client:
        for key in client.scan_iter("mail:order:*"):
            client.delete(key)
        yield client


@pytest.fixture
def outbox(monkeypatch, store) -> FakeService:
    service = FakeService()
    monkeypatch.setattr(email_tasks, "get_email_service", lambda _settings: service)
    return service


async def _order(factory, **values) -> int:
    user_id = await make_user(factory)
    values = {"status": "paid", "payment_status": "paid", "address": ADDRESS, **values}
    return await insert_order(factory, user_id, contact_email=EMAIL, **values)


async def _run(order_id: int, kind: str = "order_paid"):
    # In a thread: the task runs its own event loop.
    kwargs = {"order_id": order_id, "kind": kind}
    return await asyncio.to_thread(lambda: email_tasks.send_order_email_task.apply(kwargs=kwargs))


async def _set_status(factory, order_id: int, status: str) -> None:
    async with factory() as s:
        await s.execute(
            text("UPDATE orders SET status = :s WHERE id = :o"), {"s": status, "o": order_id}
        )
        await s.commit()


def _temporary() -> EmailError:
    return EmailError("SMTPDataError", 451, True)


def _permanent() -> EmailError:
    return EmailError("SMTPAuthenticationError", 535, False)


def _logged(caplog, level: int) -> list[str]:
    return [
        r.getMessage()
        for r in caplog.records
        if r.name == email_tasks.__name__ and r.levelno == level
    ]


def test_task_is_registered():
    celery_app.loader.import_default_modules()

    assert "notifications.send_order_email" in celery_app.tasks


async def test_sends_once(session_factory, outbox, store):
    order_id = await _order(session_factory)

    first = await _run(order_id)
    second = await _run(order_id)

    assert (first.result, second.result) == ("sent", "duplicate")
    [mail] = outbox.sent
    assert mail.to == EMAIL
    [key] = store.keys("mail:order:*")
    assert store.ttl(key) > email_tasks.CLAIM_S


async def test_quick_shipping_then_delivered(session_factory, outbox):
    order_id = await _order(session_factory, status="delivered")

    await _run(order_id, "order_status_changed")
    await _run(order_id, "order_status_changed")

    [mail] = outbox.sent
    assert "đã giao" in mail.subject


async def test_shipping_and_delivered_are_two_mails(session_factory, outbox):
    order_id = await _order(session_factory, status="shipping")
    await _run(order_id, "order_status_changed")
    await _set_status(session_factory, order_id, "delivered")

    await _run(order_id, "order_status_changed")

    assert [m.subject.split(": ")[1] for m in outbox.sent] == ["đang giao", "đã giao"]


async def test_two_workers_at_once(session_factory, outbox):
    order_id = await _order(session_factory)
    outbox.release = threading.Event()
    first = asyncio.create_task(_run(order_id))
    try:
        assert await asyncio.to_thread(outbox.sending.wait, 30)
        second = await _run(order_id)
    finally:
        outbox.release.set()

    assert ((await first).result, second.result) == ("sent", "duplicate")
    assert len(outbox.sent) == 1


async def test_temporary_error_is_retried(session_factory, outbox):
    order_id = await _order(session_factory)
    outbox.errors = [_temporary(), _temporary()]

    await _run(order_id)

    assert outbox.calls == 3 and len(outbox.sent) == 1


async def test_gives_up_after_three_retries(session_factory, outbox, caplog):
    order_id = await _order(session_factory)
    outbox.error = _temporary()

    result = await _run(order_id)

    assert result.state == "FAILURE" and outbox.calls == 4
    assert len(_logged(caplog, logging.ERROR)) == 1
    [row] = await fetch_all(session_factory, "SELECT status FROM orders WHERE id = :o", o=order_id)
    assert row == ("paid",)
    outbox.error = None
    assert (await _run(order_id)).result == "sent"


async def test_permanent_error_is_not_retried(session_factory, outbox, caplog):
    order_id = await _order(session_factory)
    outbox.errors = [_permanent()]

    result = await _run(order_id)

    assert result.result == "failed" and outbox.calls == 1
    [message] = _logged(caplog, logging.ERROR)
    assert str(order_id) in message and "535" in message
    assert (await _run(order_id)).result == "sent"


async def test_not_configured(monkeypatch, caplog):
    async def read_db(*_args):
        raise AssertionError("the database must not be read")

    monkeypatch.setattr(email_tasks, "get_email_service", lambda _settings: None)
    monkeypatch.setattr(email_tasks, "_build", read_db)

    result = await _run(1)

    assert result.result == "not_configured"
    [message] = _logged(caplog, logging.WARNING)
    assert "mail not sent: Mailtrap is not configured" in message


async def test_nothing_to_send(outbox, session_factory, caplog):
    result = await _run(999_999)

    assert result.result == "skipped" and outbox.calls == 0
    assert len(_logged(caplog, logging.WARNING)) == 1


async def test_database_error_is_retried(session_factory, outbox, monkeypatch):
    order_id = await _order(session_factory)
    build, failures = email_tasks._build, [OSError("database down")]

    async def flaky(*args):
        if failures:
            raise failures.pop()
        return await build(*args)

    monkeypatch.setattr(email_tasks, "_build", flaky)

    await _run(order_id)

    assert not failures and len(outbox.sent) == 1


def _break_redis(monkeypatch, command: str, when=lambda *a: True) -> None:
    original = getattr(redis.Redis, command)

    def broken(self, *args, **kwargs):
        if when(*args):
            raise redis.ConnectionError("redis down")
        return original(self, *args, **kwargs)

    monkeypatch.setattr(redis.Redis, command, broken)


async def test_sent_mail_is_not_repeated_when_redis_fails_after(
    session_factory, outbox, monkeypatch, caplog
):
    order_id = await _order(session_factory)
    _break_redis(monkeypatch, "set", when=lambda _key, value: value == "sent")

    result = await _run(order_id)

    assert result.result == "sent" and outbox.calls == 1
    assert len(_logged(caplog, logging.WARNING)) == 1


async def test_failed_release_does_not_hide_the_mail_error(session_factory, outbox, monkeypatch):
    """A permanent mail error stays permanent when the key cannot be removed."""
    order_id = await _order(session_factory)
    outbox.errors = [_permanent()]
    _break_redis(monkeypatch, "delete")

    result = await _run(order_id)

    assert result.result == "failed" and outbox.calls == 1


async def test_logs_hold_no_personal_data(session_factory, outbox, caplog):
    caplog.set_level(logging.DEBUG)
    order_id = await _order(session_factory)

    outbox.errors = [_permanent()]
    await _run(order_id)
    outbox.error = _temporary()
    await _run(order_id)
    outbox.error = None
    await _run(order_id)
    await _run(order_id)

    assert caplog.text
    for secret in (EMAIL, ADDRESS["recipient"], "12 Nguyễn Huệ"):
        assert secret not in caplog.text


def test_retry_delay():
    assert [email_tasks.retry_delay(n) for n in range(3)] == [30, 120, 480]
