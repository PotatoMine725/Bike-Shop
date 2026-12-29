"""The customer's cancel or the expiry job running while checkout is still opening the Checkout
Session (#65). A cancelled order must never get a payment link. Every request has its own DB
connection (NullPool), so the two really interleave."""

import asyncio
import logging

import pytest
from sqlalchemy import text

from app.modules.orders.repository import OrderRepository
from app.modules.payments.provider import PaymentProviderError
from app.workers.order_tasks import expire_overdue
from tests.orders.conftest import CHECKOUT_BODY, auth, payments, put_line  # noqa: F401

from .conftest import fetch_all, make_user

TIMEOUT = 30
SESSION = "cs_test_fake_1"


@pytest.fixture
async def cart(session_factory, catalog) -> dict:
    """A customer with 2 of a variant with 5 in stock in the cart."""
    user_id = await make_user(session_factory)
    variant = await catalog.variant(price=500_000, stock=5)
    await put_line(session_factory, user_id, variant, 2)
    return {"user": user_id, "variant": variant}


def _checkout(api, cart: dict):
    return api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(cart["user"]))


async def _settle(actor: str, api, session_factory, cart, payments) -> None:  # noqa: F811
    """The customer cancels, or the expiry job finds the order overdue."""
    [(order_id, code)] = await fetch_all(session_factory, "SELECT id, code FROM orders")
    if actor == "cancel":
        r = await api.post(f"/api/orders/{code}/cancel", headers=auth(cart["user"]))
        assert (r.status_code, r.json()["status"]) == (200, "cancelled")
        return
    async with session_factory() as s:
        await s.execute(text("UPDATE orders SET expires_at = now() - interval '10 minutes'"))
        await s.commit()
    assert await expire_overdue(session_factory, payments) == 1


async def _rows(session_factory) -> list[tuple]:
    return await fetch_all(
        session_factory,
        "SELECT o.status, p.status, p.checkout_url FROM orders o "
        "JOIN payments p ON p.order_id = o.id",
    )


@pytest.mark.parametrize("actor", ["cancel", "job"])
async def test_order_cancelled_while_the_session_is_created_gets_no_link(
    api,
    session_factory,
    catalog,
    payments,  # noqa: F811
    cart,
    actor,
):
    async def settle_meanwhile() -> None:
        payments.during_call = None
        await _settle(actor, api, session_factory, cart, payments)

    payments.during_call = settle_meanwhile

    r = await asyncio.wait_for(_checkout(api, cart), TIMEOUT)

    assert r.status_code == 409, r.text
    assert r.json() == {
        "code": "order_cancelled",
        "message": "Đơn hàng đã bị huỷ, vui lòng đặt lại.",
    }
    assert payments.sessions[SESSION].status == "expired"
    assert await _rows(session_factory) == [("cancelled", "cancelled", None)]
    assert await catalog.stock(cart["variant"]) == 5


async def test_unclosable_session_of_a_cancelled_order_is_logged(
    api,
    session_factory,
    payments,  # noqa: F811
    cart,
    caplog,
):
    async def settle_then_break() -> None:
        payments.during_call = None
        await _settle("cancel", api, session_factory, cart, payments)
        payments.error = PaymentProviderError(
            f"Invalid email: {CHECKOUT_BODY['contact_email']}",
            kind="APIConnectionError",
            request_id="req_123",
        )

    # The create call itself must succeed: break the provider only for the calls after it.
    real_create = payments.create_session

    async def create_then_settle(request):
        session = await real_create(request)
        await settle_then_break()
        return session

    payments.create_session = create_then_settle

    with caplog.at_level(logging.ERROR, logger="app.modules.orders.service"):
        r = await asyncio.wait_for(_checkout(api, cart), TIMEOUT)

    assert (r.status_code, r.json()["code"]) == (409, "order_cancelled")
    [record] = [x for x in caplog.records if x.name == "app.modules.orders.service"]
    message = record.getMessage()
    assert record.levelno == logging.ERROR
    assert "APIConnectionError" in message and "req_123" in message
    assert CHECKOUT_BODY["contact_email"] not in message
    assert record.exc_info is None
    assert await _rows(session_factory) == [("cancelled", "cancelled", None)]


@pytest.mark.parametrize("actor", ["cancel", "job"])
async def test_session_saved_after_it_was_read_as_missing_is_still_closed(
    api,
    session_factory,
    catalog,
    payments,  # noqa: F811
    cart,
    actor,
    monkeypatch,  # noqa: F811
):
    """Checkout saves the session between the canceller's first look and its cancel."""
    creating, save = asyncio.Event(), asyncio.Event()

    async def hold_create() -> None:
        payments.during_call = None
        creating.set()
        await save.wait()

    payments.during_call = hold_create
    checkout = asyncio.create_task(_checkout(api, cart))
    await asyncio.wait_for(creating.wait(), TIMEOUT)

    real_read = OrderRepository.get_checkout_session_id

    async def read_then_let_checkout_finish(repo, order_id):
        session_id = await real_read(repo, order_id)
        if not save.is_set():
            assert session_id is None
            save.set()
            await checkout
        return session_id

    monkeypatch.setattr(OrderRepository, "get_checkout_session_id", read_then_let_checkout_finish)

    await asyncio.wait_for(_settle(actor, api, session_factory, cart, payments), TIMEOUT)

    r = await checkout
    assert r.status_code == 201, r.text  # it saved first, so the canceller had to close it
    assert payments.sessions[SESSION].status == "expired"
    assert payments.expired == [SESSION]
    assert [row[:2] for row in await _rows(session_factory)] == [("cancelled", "cancelled")]
    assert await catalog.stock(cart["variant"]) == 5
