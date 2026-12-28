"""The webhook never waits for a lock without end (#158): it answers 500 in time, saves nothing,
and Stripe's next delivery of the same event is applied once."""

import asyncio
from contextlib import asynccontextmanager

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.payments import repository

from .conftest import (
    checkout_session,
    count,
    event,
    fetch_all,
    make_user,
    order_state,
    order_with_session,
    put_line,
)

TOTAL = 1_150_000
ANSWER_WITHIN = 10


@pytest.fixture(autouse=True)
def short_limit(monkeypatch):
    monkeypatch.setattr(repository, "LOCK_TIMEOUT", "300ms", raising=False)


@pytest.fixture
async def order(session_factory, catalog):
    """An order waiting for payment whose customer still has a cart."""
    user_id = await make_user(session_factory)
    variant = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", [(variant, 1)])
    await put_line(session_factory, user_id, variant, 1)
    return order_id


def _paid(order_id: int) -> dict:
    return event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))


@asynccontextmanager
async def _holding(session_factory, sql: str, **params):
    """Runs `sql` in a transaction that stays open, keeping its locks, then rolls it back."""
    async with session_factory() as s:
        await s.execute(text(sql), params)
        try:
            yield
        finally:
            await s.rollback()


async def _assert_nothing_saved(session_factory, order_id: int, mails: list) -> None:
    assert await count(session_factory, "stripe_events") == 0
    assert (await order_state(session_factory, order_id))[:2] == ("pending_payment", "pending")
    assert mails == []


async def _assert_paid_once(session_factory, order_id: int, mails: list) -> None:
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await fetch_all(
        session_factory,
        "SELECT from_status, to_status FROM order_status_history WHERE order_id = :o",
        o=order_id,
    ) == [("pending_payment", "paid")]
    assert mails == [(order_id, "order_paid")]


@pytest.mark.parametrize("table", ["orders", "carts"])
async def test_locked_row_answers_500_and_stripe_retries(
    send, session_factory, mails, order, table
):
    delivery = _paid(order)

    async with _holding(session_factory, f"SELECT 1 FROM {table} FOR UPDATE"):
        r = await asyncio.wait_for(send(delivery), ANSWER_WITHIN)

        assert r.status_code == 500, r.text
        assert r.json()["code"] == "internal_error"
        await _assert_nothing_saved(session_factory, order, mails)

    assert (await send(delivery)).status_code == 200
    await _assert_paid_once(session_factory, order, mails)
    assert (await send(delivery)).status_code == 200
    await _assert_paid_once(session_factory, order, mails)


async def test_locked_event_row_answers_500(send, session_factory, mails, order):
    """Another delivery of the same event has not committed yet."""
    delivery = _paid(order)
    insert = "INSERT INTO stripe_events (event_id, type) VALUES (:e, :t)"

    async with _holding(session_factory, insert, e=delivery["id"], t=delivery["type"]):
        r = await asyncio.wait_for(send(delivery), ANSWER_WITHIN)

        assert r.status_code == 500, r.text
        await _assert_nothing_saved(session_factory, order, mails)

    assert (await send(delivery)).status_code == 200
    await _assert_paid_once(session_factory, order, mails)


async def test_limit_ends_with_the_transaction(engine):
    async with engine.connect() as conn:
        session = AsyncSession(bind=conn)
        await repository.PaymentRepository(session).limit_lock_wait()
        assert await session.scalar(text("SHOW lock_timeout")) == "300ms"
        await session.commit()

        assert await session.scalar(text("SHOW lock_timeout")) == "0"
        await session.close()


def test_default_limit(monkeypatch):
    monkeypatch.undo()  # the short limit of the other tests

    assert repository.LOCK_TIMEOUT == "5s"
