"""`orders.expire_overdue` (#65, AC38, AC40, AC41): the safety net for a lost or late webhook."""

import asyncio
import logging

import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.modules.orders import notify
from app.modules.payments.provider import PaymentProviderError
from app.workers import order_tasks
from app.workers.celery_app import celery_app
from app.workers.order_tasks import expire_overdue

from .conftest import count, fetch_all, insert_order, make_user


@pytest.fixture
def mails(monkeypatch) -> list[tuple[int, str]]:
    queued: list[tuple[int, str]] = []
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: queued.append((o, k)))
    return queued


@pytest.fixture
def make_order(session_factory, catalog, payments):
    """An order for 2 of its own variant (3 left in stock), `overdue` minutes past its
    deadline, with an `open` session at the provider unless `session` is False."""

    async def _make(
        *, overdue: int = 10, session: bool = True, payment_status: str = "pending"
    ) -> dict:
        user_id = await make_user(session_factory)
        variant = await catalog.variant(stock=3)
        order_id = await insert_order(session_factory, user_id, items=[(variant, 2)])
        session_id = f"cs_test_job_{order_id}" if session else None
        if session_id:
            payments.open_session(session_id, order_id, amount=1_150_000)
        async with session_factory() as s:
            await s.execute(
                text(
                    "UPDATE orders SET expires_at = now() - make_interval(mins => :m) WHERE id = :o"
                ),
                {"m": overdue, "o": order_id},
            )
            await s.execute(
                text(
                    "UPDATE payments SET stripe_session_id = :s, status = :st WHERE order_id = :o"
                ),
                {"s": session_id, "st": payment_status, "o": order_id},
            )
            await s.commit()
        return {"id": order_id, "variant": variant, "session": session_id}

    return _make


async def _state(session_factory, order: dict) -> tuple:
    [row] = await fetch_all(
        session_factory,
        "SELECT o.status, p.status FROM orders o JOIN payments p ON p.order_id = o.id "
        "WHERE o.id = :o",
        o=order["id"],
    )
    return row


async def test_open_session_is_expired_then_cancelled(
    session_factory, catalog, payments, make_order
):
    order = await make_order()

    assert await expire_overdue(session_factory, payments) == 1

    assert payments.expired == [order["session"]]
    assert await _state(session_factory, order) == ("cancelled", "cancelled")
    assert await catalog.stock(order["variant"]) == 5
    assert await fetch_all(
        session_factory, "SELECT from_status, to_status, changed_by FROM order_status_history"
    ) == [("pending_payment", "cancelled", None)]


async def test_expired_session_is_cancelled(session_factory, catalog, payments, make_order):
    order = await make_order()
    await payments.expire_session(order["session"])
    payments.expired.clear()

    await expire_overdue(session_factory, payments)

    assert payments.expired == []
    assert await _state(session_factory, order) == ("cancelled", "cancelled")
    assert await catalog.stock(order["variant"]) == 5


async def test_paid_session_marks_the_order_paid(
    session_factory, catalog, payments, make_order, mails
):
    """The `completed` webhook was lost."""
    order = await make_order()
    payments.pay(order["session"])

    await expire_overdue(session_factory, payments)

    assert await _state(session_factory, order) == ("paid", "paid")
    assert await catalog.stock(order["variant"]) == 3
    assert mails == [(order["id"], "order_paid")]


async def test_order_without_session_is_cancelled_without_calling_stripe(
    session_factory, catalog, payments, make_order
):
    order = await make_order(session=False)

    await expire_overdue(session_factory, payments)

    assert (payments.retrieved, payments.expired) == ([], [])
    assert await _state(session_factory, order) == ("cancelled", "cancelled")
    assert await catalog.stock(order["variant"]) == 5


@pytest.mark.parametrize(
    "kwargs",
    [{"overdue": -5}, {"overdue": 1}, {"payment_status": "review"}],
    ids=["not yet due", "within the 2 minute margin", "in review"],
)
async def test_order_left_alone(session_factory, catalog, payments, make_order, kwargs):
    order = await make_order(**kwargs)

    assert await expire_overdue(session_factory, payments) == 0

    assert payments.retrieved == []
    assert (await _state(session_factory, order))[0] == "pending_payment"
    assert await catalog.stock(order["variant"]) == 3


async def test_one_failing_order_does_not_block_the_others(
    session_factory, catalog, payments, make_order
):
    first = await make_order(overdue=30)
    broken = await make_order(overdue=20)
    last = await make_order(overdue=10)
    payments.broken = {broken["session"]}

    assert await expire_overdue(session_factory, payments) == 2

    assert await _state(session_factory, first) == ("cancelled", "cancelled")
    assert await _state(session_factory, broken) == ("pending_payment", "pending")
    assert await catalog.stock(broken["variant"]) == 3
    assert await _state(session_factory, last) == ("cancelled", "cancelled")


async def test_at_most_fifty_orders_oldest_first(session_factory, payments, make_order):
    newest = await make_order(overdue=5, session=False)
    for _ in range(50):
        await make_order(overdue=60, session=False)

    assert await expire_overdue(session_factory, payments) == 50

    assert await _state(session_factory, newest) == ("pending_payment", "pending")
    assert await expire_overdue(session_factory, payments) == 1


async def test_without_a_provider_only_orders_without_session_are_cancelled(
    session_factory, make_order
):
    with_session = await make_order()
    without = await make_order(session=False)

    assert await expire_overdue(session_factory, None) == 1

    assert await _state(session_factory, with_session) == ("pending_payment", "pending")
    assert await _state(session_factory, without) == ("cancelled", "cancelled")


def test_beat_schedule_runs_expiry_every_5_minutes():
    entry = celery_app.conf.beat_schedule["orders-expire-overdue"]
    assert entry == {"task": "orders.expire_overdue", "schedule": 300.0}
    assert "app.workers.order_tasks" in celery_app.conf.include


async def test_celery_task_runs_the_job(session_factory, payments, make_order, monkeypatch):
    """What `celery call orders.expire_overdue` runs: its own event loop and DB engine."""
    order = await make_order()
    monkeypatch.setattr(order_tasks, "_provider", lambda settings: payments)

    assert await asyncio.to_thread(celery_app.tasks["orders.expire_overdue"]) == 1

    assert await _state(session_factory, order) == ("cancelled", "cancelled")
    assert await count(session_factory, "order_status_history") == 1


@pytest.mark.parametrize(
    "key, configured", [("", False), ("sk_live_x", False), ("sk_test_x", True)]
)
def test_task_only_uses_a_test_key(key, configured):
    assert (order_tasks._provider(Settings(stripe_secret_key=key)) is not None) is configured


async def test_failed_close_is_logged_without_the_provider_message(
    session_factory, payments, make_order, caplog
):
    order = await make_order()
    payments.error = PaymentProviderError(
        "Invalid email: an.nguyen@example.com",
        kind="InvalidRequestError",
        request_id="req_123",
    )

    with caplog.at_level(logging.WARNING, logger="app.workers.order_tasks"):
        assert await expire_overdue(session_factory, payments) == 0

    [record] = [x for x in caplog.records if x.name == "app.workers.order_tasks"]
    message = record.getMessage()
    assert str(order["id"]) in message
    assert "InvalidRequestError" in message and "req_123" in message
    assert "an.nguyen@example.com" not in caplog.text
    assert record.exc_info is None
