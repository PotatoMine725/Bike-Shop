"""Checkout creates a Stripe Checkout Session after the order commits (#63, AC15–AC19)."""

import logging

import pytest
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.payments.deps import get_payment_provider
from app.modules.payments.provider import PaymentProviderError

from .conftest import CHECKOUT_BODY, auth, cart_rows, count, fetch_all, make_user, put_line

URL = "/api/orders/checkout"


async def _checkout(api, user_id):
    return await api.post(URL, json=CHECKOUT_BODY, headers=auth(user_id))


async def test_checkout_creates_session(api, session_factory, catalog, payments):
    user_id = await make_user(session_factory)
    p = await catalog.product()
    v = await catalog.variant(product_id=p, price=1_200_000, stock=5, attributes={"size": "M"})
    await put_line(session_factory, user_id, v, 2)

    r = await _checkout(api, user_id)

    assert r.status_code == 201, r.text
    body = r.json()
    [(order_id, code, expires_at, key, session_id, url)] = await fetch_all(
        session_factory,
        "SELECT o.id, o.code, o.expires_at, p.idempotency_key::text, p.stripe_session_id, "
        "p.checkout_url FROM orders o JOIN payments p ON p.order_id = o.id",
    )
    [request] = payments.created
    frontend = get_settings().frontend_url
    [name] = await fetch_all(session_factory, "SELECT name FROM products WHERE id = :p", p=p)
    assert request.order_id == order_id
    assert request.order_code == code == body["code"]
    assert request.amount == body["total"] == 2_550_000
    assert request.description == f"{name[0]} (M) x 2"
    assert request.customer_email == CHECKOUT_BODY["contact_email"]
    assert request.expires_at == expires_at
    assert request.success_url == f"{frontend}/checkout/success?code={code}"
    assert request.cancel_url == f"{frontend}/checkout/cancel?code={code}"
    assert request.idempotency_key == key
    assert session_id == "cs_test_fake_1"
    assert url == payments.url(session_id)
    assert body["payment"] == {"status": "pending", "checkout_url": url, "paid_at": None}


async def test_no_lock_is_held_while_calling_stripe(api, session_factory, catalog, payments):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)
    locked: list[str] = []

    async def grab_locks() -> None:
        # Raises (lock not available) if checkout still holds any of these rows.
        async with session_factory() as s:
            for table, where in (
                ("carts", "user_id = :u"),
                ("orders", "user_id = :u"),
                ("product_variants", "id = :v"),
                ("payments", "order_id IN (SELECT id FROM orders WHERE user_id = :u)"),
            ):
                await s.execute(
                    text(f"SELECT 1 FROM {table} WHERE {where} FOR UPDATE NOWAIT"),
                    {"u": user_id, "v": v},
                )
                locked.append(table)
            await s.rollback()

    payments.during_call = grab_locks

    r = await _checkout(api, user_id)

    assert r.status_code == 201, r.text
    assert locked == ["carts", "orders", "product_variants", "payments"]


@pytest.mark.parametrize(
    "error",
    [PaymentProviderError("amount_too_large"), PaymentProviderError("timed out")],
    ids=["refused", "timeout"],
)
async def test_failed_session_cancels_order(api, session_factory, catalog, payments, error):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 2)
    cart_before = await cart_rows(session_factory)
    payments.error = error

    r = await _checkout(api, user_id)

    assert r.status_code == 502
    assert r.json() == {
        "code": "payment_provider_error",
        "message": "Cổng thanh toán đang gặp sự cố, vui lòng thử lại sau.",
    }
    assert await fetch_all(
        session_factory,
        "SELECT o.status, p.status, p.stripe_session_id FROM orders o "
        "JOIN payments p ON p.order_id = o.id",
    ) == [("cancelled", "cancelled", None)]
    assert await fetch_all(
        session_factory,
        "SELECT from_status, to_status, changed_by FROM order_status_history ORDER BY id",
    ) == [(None, "pending_payment", user_id), ("pending_payment", "cancelled", None)]
    assert await catalog.stock(v) == 5
    assert await cart_rows(session_factory) == cart_before

    payments.error = None
    again = await _checkout(api, user_id)
    assert again.status_code == 201, again.text
    assert await catalog.stock(v) == 3


@pytest.mark.parametrize("key", ["", "sk_live_abc", "pk_test_abc"])
async def test_checkout_without_test_key_is_refused(api, session_factory, catalog, key):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)
    app.dependency_overrides.pop(get_payment_provider)
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_secret_key=key)
    try:
        r = await _checkout(api, user_id)
    finally:
        app.dependency_overrides.pop(get_settings)

    assert r.status_code == 503
    assert r.json() == {
        "code": "payment_not_configured",
        "message": "Thanh toán trực tuyến chưa sẵn sàng.",
    }
    assert await count(session_factory, "orders") == 0
    assert await catalog.stock(v) == 5


@pytest.mark.parametrize("key", ["sk_test_abc", "rk_test_abc"])
def test_test_keys_give_the_stripe_provider(key):
    from app.modules.payments.stripe_provider import StripePaymentProvider

    assert isinstance(get_payment_provider(Settings(stripe_secret_key=key)), StripePaymentProvider)


async def test_failed_session_is_logged_without_personal_data(
    api, session_factory, catalog, payments, caplog
):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    await put_line(session_factory, user_id, v, 1)
    payments.error = PaymentProviderError(
        f"Invalid email: {CHECKOUT_BODY['contact_email']}",
        kind="InvalidRequestError",
        request_id="req_123",
    )

    with caplog.at_level(logging.ERROR, logger="app.modules.orders.service"):
        r = await _checkout(api, user_id)

    assert r.status_code == 502
    [(order_id,)] = await fetch_all(session_factory, "SELECT id FROM orders")
    [record] = [x for x in caplog.records if x.name == "app.modules.orders.service"]
    message = record.getMessage()
    assert record.levelno == logging.ERROR
    assert str(order_id) in message
    assert "InvalidRequestError" in message and "req_123" in message
    # Neither the provider's message (it may echo request data) nor the traceback is logged.
    assert CHECKOUT_BODY["contact_email"] not in message
    assert record.exc_info is None
