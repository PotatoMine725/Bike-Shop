"""Duplicates, DB errors and mail errors (#64, AC27, AC32, AC33). Every request has its own DB
connection (NullPool), so concurrent deliveries really run in parallel."""

import asyncio

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.modules.orders import notify
from app.modules.orders.service import OrderService

from .conftest import (
    checkout_session,
    count,
    event,
    fetch_all,
    make_user,
    order_state,
    order_with_session,
)

TOTAL = 1_150_000
TIMEOUT = 30


def _paid(order_id: int, event_id: str | None = None) -> dict:
    return event(
        "checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL), event_id
    )


def _expired(order_id: int) -> dict:
    obj = checkout_session("cs_test_1", order_id, TOTAL, payment_status="unpaid", status="expired")
    return event("checkout.session.expired", obj)


async def _history(session_factory, order_id: int) -> list[tuple]:
    return await fetch_all(
        session_factory,
        "SELECT from_status, to_status FROM order_status_history WHERE order_id = :o",
        o=order_id,
    )


async def _wait_until_blocked(session_factory) -> None:
    """Returns once some backend of this DB waits on a lock (fails after TIMEOUT)."""
    async with asyncio.timeout(TIMEOUT):
        while True:
            async with session_factory() as s:
                waiting = await s.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
                    )
                )
            if waiting:
                return
            await asyncio.sleep(0.05)


async def test_same_event_twice_in_a_row(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])
    delivery = _paid(order_id)

    first, second = await send(delivery), await send(delivery)

    assert (first.status_code, second.status_code) == (200, 200)
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await _history(session_factory, order_id) == [("pending_payment", "paid")]
    assert await count(session_factory, "stripe_events") == 1
    assert mails == [(order_id, "order_paid")]


async def test_same_event_twice_at_once(send, session_factory, catalog, mails, monkeypatch):
    """The second delivery arrives while the first is still inside its transaction: it waits
    on the stripe_events row, then sees the event as processed."""
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])
    real_mark_paid = OrderService.mark_paid
    calls = 0

    async def slow_mark_paid(self, *args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 1:
            await _wait_until_blocked(session_factory)
        return await real_mark_paid(self, *args, **kwargs)

    monkeypatch.setattr(OrderService, "mark_paid", slow_mark_paid)
    delivery = _paid(order_id)

    results = await asyncio.wait_for(asyncio.gather(send(delivery), send(delivery)), TIMEOUT)

    assert [r.status_code for r in results] == [200, 200]
    assert calls == 1
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await _history(session_factory, order_id) == [("pending_payment", "paid")]
    assert await count(session_factory, "stripe_events") == 1
    assert mails == [(order_id, "order_paid")]


async def test_concurrent_deliveries_change_the_order_once(send, session_factory, catalog, mails):
    for i in range(5):
        user_id = await make_user(session_factory)
        order_id = await order_with_session(session_factory, user_id, f"cs_test_{i}")
        obj = checkout_session(f"cs_test_{i}", order_id, TOTAL, payment_intent=f"pi_test_{i}")
        delivery = event("checkout.session.completed", obj)

        results = await asyncio.wait_for(
            asyncio.gather(*(send(delivery) for _ in range(3))), TIMEOUT
        )

        assert [r.status_code for r in results] == [200, 200, 200]
        assert await _history(session_factory, order_id) == [("pending_payment", "paid")]
        assert mails == [(order_id, "order_paid")]
        mails.clear()


async def test_paid_and_expired_at_once(send, session_factory, catalog, mails):
    """Whichever wins, stock and money stay consistent: paid keeps the stock taken; cancelled
    gets it back once and the late payment goes to review."""
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 2)])

    results = await asyncio.wait_for(
        asyncio.gather(send(_paid(order_id)), send(_expired(order_id))), TIMEOUT
    )

    assert [r.status_code for r in results] == [200, 200]
    state = (await order_state(session_factory, order_id))[:3]
    if state[0] == "paid":
        assert state == ("paid", "paid", None)
        assert await catalog.stock(v) == 3
        assert mails == [(order_id, "order_paid")]
    else:
        assert state == ("cancelled", "review", "paid_after_cancel")
        assert await catalog.stock(v) == 5
        assert mails == []
    assert len(await _history(session_factory, order_id)) == 1


async def test_db_error_saves_nothing_and_stripe_can_retry(
    send, session_factory, catalog, mails, monkeypatch
):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])

    async def broken(*_a, **_kw):
        raise OperationalError("UPDATE orders", {}, Exception("connection lost"))

    monkeypatch.setattr(OrderService, "mark_paid", broken)
    delivery = _paid(order_id)

    r = await send(delivery)

    assert r.status_code == 500
    assert r.json()["code"] == "internal_error"
    assert await count(session_factory, "stripe_events") == 0
    assert (await order_state(session_factory, order_id))[:2] == ("pending_payment", "pending")
    assert mails == []

    monkeypatch.undo()
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: mails.append((o, k)))

    retry = await send(delivery)

    assert retry.status_code == 200, retry.text
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert mails == [(order_id, "order_paid")]


@pytest.mark.parametrize("error", [ConnectionError("redis down"), RuntimeError("bug")])
async def test_mail_error_does_not_fail_the_webhook(send, session_factory, monkeypatch, error):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1")

    def broken(*_a, **_kw):
        raise error

    monkeypatch.setattr(notify, "enqueue_order_email", broken)

    r = await send(_paid(order_id))

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await count(session_factory, "stripe_events") == 1
