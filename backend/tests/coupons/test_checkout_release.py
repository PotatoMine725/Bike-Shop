"""A held coupon use (#160): given back once when an unpaid order is cancelled, on every cancel
path; kept once the order is paid, refunds included.

Coupons start at `used_count=5`: the count never goes below 0, so starting at 0 would hide a use
given back twice."""

import pytest
from sqlalchemy import text

from app.modules.payments.provider import PaymentProviderError
from app.workers.order_tasks import expire_overdue
from tests.orders.admin_helpers import admin_api, make_admin  # noqa: F401
from tests.orders.conftest import auth, fetch_all
from tests.orders.refund_helpers import refund, refund_key
from tests.payments.conftest import (  # noqa: F401  (fixtures are found by name)
    checkout_session,
    event,
    mails,
    send,
    webhook_secret,
)
from tests.payments.test_webhook_refund import refund_event

from .checkout_helpers import buyer, checkout
from .conftest import add_coupon, used_count

USED = 5
STOCK = 5


@pytest.fixture
async def coupon(session_factory) -> int:
    return await add_coupon(session_factory, used_count=USED)


@pytest.fixture
async def variant(catalog) -> int:
    return await catalog.variant(price=500_000, stock=STOCK)


async def _place(api, session_factory, variant: int, code: str | None = "SALE10") -> dict:
    """An order made by checkout for 2 of `variant`."""
    user_id = await buyer(session_factory, (variant, 2))
    r = await checkout(api, user_id, code)
    assert r.status_code == 201, r.text
    [(order_id, session_id)] = await fetch_all(
        session_factory,
        "SELECT o.id, p.stripe_session_id FROM orders o JOIN payments p ON p.order_id = o.id "
        "WHERE o.code = :c",
        c=r.json()["code"],
    )
    return {
        "id": order_id,
        "code": r.json()["code"],
        "total": r.json()["total"],
        "user": user_id,
        "session": session_id,
    }


def _cancel(api, order: dict):
    return api.post(f"/api/orders/{order['code']}/cancel", headers=auth(order["user"]))


def _expired(order: dict, event_id: str | None = None) -> dict:
    obj = checkout_session(
        order["session"],
        order["id"],
        order["total"],
        payment_status="unpaid",
        status="expired",
        payment_intent=None,
    )
    return event("checkout.session.expired", obj, event_id)


async def _make_overdue(session_factory, order: dict) -> None:
    async with session_factory() as s:
        await s.execute(
            text("UPDATE orders SET expires_at = now() - interval '10 minutes' WHERE id = :o"),
            {"o": order["id"]},
        )
        await s.commit()


async def _statuses(session_factory) -> list[str]:
    return [r[0] for r in await fetch_all(session_factory, "SELECT status FROM orders")]


@pytest.mark.parametrize("path", ["customer", "admin", "expired_webhook", "job", "stripe_error"])
async def test_cancel_returns_the_use_once(
    admin_api,  # noqa: F811
    send,  # noqa: F811
    session_factory,
    catalog,
    payments,
    coupon,
    variant,
    path,
):
    api = admin_api
    if path == "stripe_error":
        payments.error = PaymentProviderError("down")

        async def act() -> None:
            user_id = await buyer(session_factory, (variant, 2))
            r = await checkout(api, user_id, "SALE10")
            assert r.status_code == 502, r.text

    else:
        order = await _place(api, session_factory, variant)
        assert await used_count(session_factory, coupon) == USED + 1
        admin = await make_admin(session_factory)
        if path == "job":
            await _make_overdue(session_factory, order)

        async def act() -> None:
            if path == "customer":
                await _cancel(api, order)
            elif path == "admin":
                await api.patch(
                    f"/api/admin/orders/{order['id']}/status",
                    json={"status": "cancelled"},
                    headers=auth(admin),
                )
            elif path == "expired_webhook":
                assert (await send(_expired(order))).status_code == 200
            else:
                await expire_overdue(session_factory, payments)

    for _ in range(2):
        await act()

        assert await used_count(session_factory, coupon) == USED
        assert set(await _statuses(session_factory)) == {"cancelled"}
        assert await catalog.stock(variant) == STOCK


async def test_duplicate_expired_webhooks_return_one_use(
    api,
    send,  # noqa: F811
    session_factory,
    coupon,
    variant,
):
    order = await _place(api, session_factory, variant)
    first = _expired(order, "evt_test_expired_1")

    for payload in (first, first, _expired(order, "evt_test_expired_2")):
        assert (await send(payload)).status_code == 200

    assert await used_count(session_factory, coupon) == USED


async def test_order_cancelled_during_checkout_returns_one_use(
    api, session_factory, payments, coupon, variant
):
    user_id = await buyer(session_factory, (variant, 2))

    async def cancel_it() -> None:
        payments.during_call = None
        [(code,)] = await fetch_all(session_factory, "SELECT code FROM orders")
        assert (await _cancel(api, {"code": code, "user": user_id})).status_code == 200

    payments.during_call = cancel_it

    r = await checkout(api, user_id, "SALE10")

    assert (r.status_code, r.json()["code"]) == (409, "order_cancelled")
    assert await used_count(session_factory, coupon) == USED


async def test_cancel_response_shows_cancelled(api, session_factory, coupon, variant):
    order = await _place(api, session_factory, variant)

    r = await _cancel(api, order)

    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["payment"]["status"]) == ("cancelled", "cancelled")


async def test_cancel_without_coupon_touches_no_coupon(api, session_factory, coupon, variant):
    order = await _place(api, session_factory, variant, code=None)

    assert (await _cancel(api, order)).status_code == 200

    assert await used_count(session_factory, coupon) == USED


async def test_released_use_can_be_used_again(api, session_factory, variant):
    coupon_id = await add_coupon(session_factory, max_uses=USED + 1, used_count=USED)
    first = await _place(api, session_factory, variant)
    second = await buyer(session_factory, (variant, 2))
    r = await checkout(api, second, "SALE10")
    assert (r.status_code, r.json()["code"]) == (409, "coupon_exhausted")

    assert (await _cancel(api, first)).status_code == 200
    r = await checkout(api, second, "SALE10")

    assert r.status_code == 201, r.text
    assert await used_count(session_factory, coupon_id) == USED + 1


@pytest.mark.parametrize("refund_status", ["succeeded", "pending"])
async def test_paid_order_keeps_its_use(
    admin_api,  # noqa: F811
    send,  # noqa: F811
    mails,  # noqa: F811
    session_factory,
    catalog,
    payments,
    coupon,
    variant,
    refund_status,
):
    api = admin_api
    order = await _place(api, session_factory, variant)
    intent = f"pi_{order['id']}"
    paid = checkout_session(order["session"], order["id"], order["total"], payment_intent=intent)
    assert (await send(event("checkout.session.completed", paid))).status_code == 200
    assert await _statuses(session_factory) == ["paid"]
    assert await used_count(session_factory, coupon) == USED + 1

    assert (await send(_expired(order))).status_code == 200
    assert await used_count(session_factory, coupon) == USED + 1

    payments.charged = order["total"]
    payments.refund_status = refund_status
    admin = await make_admin(session_factory)
    r = await refund(api, admin, order["id"])
    assert r.status_code == 200, r.text
    if refund_status == "pending":
        key = await refund_key(session_factory, order["id"])
        updated = refund_event(intent, amount=order["total"], key=key)
        assert (await send(updated)).status_code == 200

    assert await _statuses(session_factory) == ["refunded"]
    assert await catalog.stock(variant) == STOCK
    assert await used_count(session_factory, coupon) == USED + 1
