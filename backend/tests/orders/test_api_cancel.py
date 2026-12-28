"""`POST /api/orders/{code}/cancel` (#65, AC34–AC37). The Checkout Session is closed at the
provider before the order is cancelled."""

import json
import logging

import pytest
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.orders import notify
from app.modules.payments.deps import get_payment_provider
from app.modules.payments.provider import PaymentProviderError

from .conftest import (
    ADDRESS,
    CHECKOUT_BODY,
    auth,
    count,
    fetch_all,
    insert_order,
    make_user,
    put_line,
)


@pytest.fixture
def mails(monkeypatch) -> list[tuple[int, str]]:
    queued: list[tuple[int, str]] = []
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: queued.append((o, k)))
    return queued


@pytest.fixture
async def order(api, session_factory, catalog):
    """A customer's order for 2 of a variant with 5 in stock, made by checkout."""
    user_id = await make_user(session_factory)
    variant = await catalog.variant(price=1_200_000, stock=5)
    await put_line(session_factory, user_id, variant, 2)
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))
    assert r.status_code == 201, r.text
    [(order_id,)] = await fetch_all(session_factory, "SELECT id FROM orders")
    return {"id": order_id, "code": r.json()["code"], "user": user_id, "variant": variant}


async def _cancel(api, user_id: str, code: str):
    return await api.post(f"/api/orders/{code}/cancel", headers=auth(user_id))


async def _state(session_factory) -> list[tuple]:
    return await fetch_all(
        session_factory,
        "SELECT o.status, p.status FROM orders o JOIN payments p ON p.order_id = o.id",
    )


async def _history(session_factory) -> list[tuple]:
    return await fetch_all(
        session_factory,
        "SELECT from_status, to_status, changed_by FROM order_status_history ORDER BY id",
    )


async def test_cancel_expires_session_then_cancels(
    api, session_factory, catalog, payments, order, mails
):
    seen_by_provider: list[tuple] = []

    async def look() -> None:
        seen_by_provider.extend(await _state(session_factory))

    payments.during_call = look

    r = await _cancel(api, order["user"], order["code"].lower())

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["code"], body["status"]) == (order["code"], "cancelled")
    assert body["payment"] == {"status": "cancelled", "checkout_url": None, "paid_at": None}
    assert payments.expired == ["cs_test_fake_1"]
    # Retrieve and expire both happened while the order was still waiting for payment.
    assert seen_by_provider == [("pending_payment", "pending")] * 2
    assert await catalog.stock(order["variant"]) == 5
    assert await _history(session_factory) == [
        (None, "pending_payment", order["user"]),
        ("pending_payment", "cancelled", order["user"]),
    ]
    assert mails == []


async def test_no_lock_is_held_while_calling_stripe(api, session_factory, payments, order):
    calls = 0

    async def grab_locks() -> None:
        nonlocal calls
        async with session_factory() as s:
            for table in ("orders", "payments", "product_variants"):
                await s.execute(text(f"SELECT 1 FROM {table} FOR UPDATE NOWAIT"))
            await s.rollback()
        calls += 1

    payments.during_call = grab_locks

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 200, r.text
    assert calls == 2


async def test_already_expired_session_cancels(api, session_factory, catalog, payments, order):
    await payments.expire_session("cs_test_fake_1")
    payments.expired.clear()

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 200, r.text
    assert payments.expired == []
    assert await catalog.stock(order["variant"]) == 5


async def test_order_without_session_is_cancelled_without_calling_stripe(
    api, session_factory, catalog, payments
):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await insert_order(session_factory, user_id, items=[(v, 2)])
    async with session_factory() as s:  # the response needs a real address
        await s.execute(
            text("UPDATE orders SET shipping_address = CAST(:a AS jsonb)"),
            {"a": json.dumps(ADDRESS)},
        )
        await s.commit()
    [(code,)] = await fetch_all(session_factory, "SELECT code FROM orders")

    r = await _cancel(api, user_id, code)

    assert r.status_code == 200, r.text
    assert await catalog.stock(v) == 5
    assert (payments.retrieved, payments.expired) == ([], [])


@pytest.mark.parametrize("when", ["before", "during"])
async def test_paid_order_is_not_cancelled(
    api, session_factory, catalog, payments, order, mails, when
):
    """Paid before the request (webhook not arrived yet), or between retrieve and expire."""

    async def pay(session_id: str) -> None:
        payments.pay(session_id)

    if when == "before":
        payments.pay("cs_test_fake_1")
    else:
        payments.before_expire = pay

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 409
    assert r.json()["code"] == "order_already_paid"
    assert await _state(session_factory) == [("paid", "paid")]
    assert await catalog.stock(order["variant"]) == 3
    assert mails == [(order["id"], "order_paid")]


async def test_completed_session_with_wrong_amount_goes_to_review(
    api, session_factory, catalog, payments, order, mails
):
    payments.pay("cs_test_fake_1")
    session = payments.sessions["cs_test_fake_1"]
    payments.sessions["cs_test_fake_1"] = type(session)(
        **{**session.__dict__, "amount_total": 1_000}
    )

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 409
    assert r.json()["code"] == "order_already_paid"
    assert await _state(session_factory) == [("pending_payment", "review")]
    assert await catalog.stock(order["variant"]) == 3
    assert mails == []


@pytest.mark.parametrize("status", ["paid", "processing", "cancelled", "delivered"])
async def test_order_not_waiting_is_refused(api, session_factory, catalog, payments, status):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await insert_order(session_factory, user_id, status=status, items=[(v, 1)])
    [(code,)] = await fetch_all(session_factory, "SELECT code FROM orders")

    r = await _cancel(api, user_id, code)

    assert r.status_code == 409
    assert r.json() == {
        "code": "order_not_cancellable",
        "message": "Chỉ huỷ được đơn đang chờ thanh toán. "
        "Đơn đã thanh toán, vui lòng liên hệ cửa hàng.",
    }
    assert await catalog.stock(v) == 3
    assert (payments.retrieved, payments.expired) == ([], [])


async def test_someone_elses_order_looks_missing(api, session_factory, payments, order):
    other = await make_user(session_factory)

    theirs = await _cancel(api, other, order["code"])
    missing = await _cancel(api, other, "BK0000-0000")

    assert theirs.status_code == missing.status_code == 404
    assert theirs.json() == missing.json()
    assert theirs.json()["code"] == "order_not_found"
    assert await _state(session_factory) == [("pending_payment", "pending")]
    assert payments.expired == []


async def test_stripe_not_answering_changes_nothing(api, session_factory, catalog, payments, order):
    payments.error = PaymentProviderError("timed out")

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 502
    assert r.json()["code"] == "payment_provider_error"
    assert await _state(session_factory) == [("pending_payment", "pending")]
    assert await catalog.stock(order["variant"]) == 3
    assert await count(session_factory, "order_status_history") == 1


async def test_cancel_without_test_key_is_refused(api, session_factory, order):
    app.dependency_overrides.pop(get_payment_provider)
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_secret_key="")
    try:
        r = await _cancel(api, order["user"], order["code"])
    finally:
        app.dependency_overrides.pop(get_settings)

    assert r.status_code == 503
    assert r.json()["code"] == "payment_not_configured"
    assert await _state(session_factory) == [("pending_payment", "pending")]


async def test_cancel_needs_a_token(api, order):
    r = await api.post(f"/api/orders/{order['code']}/cancel")

    assert r.status_code == 401


async def test_failed_close_is_logged_without_personal_data(
    api, session_factory, payments, order, caplog
):
    payments.error = PaymentProviderError(
        f"Invalid email: {CHECKOUT_BODY['contact_email']}",
        kind="InvalidRequestError",
        request_id="req_123",
    )

    with caplog.at_level(logging.WARNING, logger="app.modules.orders.service"):
        r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 502
    [record] = [x for x in caplog.records if x.name == "app.modules.orders.service"]
    message = record.getMessage()
    assert str(order["id"]) in message
    assert "InvalidRequestError" in message and "req_123" in message
    assert CHECKOUT_BODY["contact_email"] not in message
    assert record.exc_info is None


async def test_settled_payment_clears_an_earlier_review_reason(
    api, session_factory, payments, order, mails
):
    """A mismatch put the payment in `review`; the session read on cancel now matches."""
    async with session_factory() as s:
        await s.execute(
            text("UPDATE payments SET status = 'review', review_reason = 'amount_mismatch'")
        )
        await s.commit()
    payments.pay("cs_test_fake_1")

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 409
    assert r.json()["code"] == "order_already_paid"
    assert await _state(session_factory) == [("paid", "paid")]
    assert await fetch_all(session_factory, "SELECT review_reason FROM payments") == [(None,)]
    assert mails == [(order["id"], "order_paid")]


async def test_already_expired_session_cancels_order_and_payment(
    api, session_factory, payments, order
):
    await payments.expire_session("cs_test_fake_1")

    r = await _cancel(api, order["user"], order["code"])

    assert r.status_code == 200, r.text
    assert await _state(session_factory) == [("cancelled", "cancelled")]


async def test_order_without_session_cancels_order_and_payment(api, session_factory):
    user_id = await make_user(session_factory)
    await insert_order(session_factory, user_id)
    async with session_factory() as s:  # the response needs a real address
        await s.execute(
            text("UPDATE orders SET shipping_address = CAST(:a AS jsonb)"),
            {"a": json.dumps(ADDRESS)},
        )
        await s.commit()
    [(code,)] = await fetch_all(session_factory, "SELECT code FROM orders")

    r = await _cancel(api, user_id, code)

    assert r.status_code == 200, r.text
    assert await _state(session_factory) == [("cancelled", "cancelled")]


async def test_cancel_nul_in_order_code_is_404(api, session_factory, payments):
    user_id = await make_user(session_factory)

    r = await _cancel(api, user_id, "BK%00")

    assert r.status_code == 404, r.text
    assert r.json()["code"] == "order_not_found"
    assert payments.expired == []
