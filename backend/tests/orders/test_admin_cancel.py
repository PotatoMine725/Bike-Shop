"""An admin cancels an order waiting for payment (#66, AC46). The Checkout Session is closed
first, as in the customer's cancel."""

import logging

import pytest

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.orders import notify
from app.modules.payments.deps import get_optional_payment_provider
from app.modules.payments.provider import PaymentProviderError

from .admin_helpers import admin_api, make_admin  # noqa: F401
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
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


@pytest.fixture
async def order(admin_api, session_factory, catalog):  # noqa: F811
    """A customer's order for 2 of a variant with 5 in stock, made by checkout."""
    user_id = await make_user(session_factory)
    variant = await catalog.variant(price=1_200_000, stock=5)
    await put_line(session_factory, user_id, variant, 2)
    r = await admin_api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))
    assert r.status_code == 201, r.text
    [(order_id,)] = await fetch_all(session_factory, "SELECT id FROM orders")
    return {"id": order_id, "variant": variant, "user": user_id}


async def _cancel(admin_api, admin: str, order_id: int):  # noqa: F811
    return await admin_api.patch(
        f"/api/admin/orders/{order_id}/status", json={"status": "cancelled"}, headers=auth(admin)
    )


async def _state(session_factory) -> list[tuple]:
    return await fetch_all(
        session_factory,
        "SELECT o.status, p.status FROM orders o JOIN payments p ON p.order_id = o.id",
    )


async def test_cancel_closes_session_and_returns_stock(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,
):
    r = await _cancel(admin_api, admin, order["id"])

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "cancelled"
    assert payments.expired == ["cs_test_fake_1"]
    assert await catalog.stock(order["variant"]) == 5
    assert await _state(session_factory) == [("cancelled", "cancelled")]
    assert (
        await fetch_all(
            session_factory, "SELECT to_status, changed_by FROM order_status_history ORDER BY id"
        )
    )[-1] == ("cancelled", admin)
    assert mails == []


@pytest.mark.parametrize(
    "status", ["paid", "processing", "shipping", "delivered", "cancelled", "refunding", "refunded"]
)
async def test_not_pending_is_409_without_calling_stripe(
    admin_api,  # noqa: F811
    session_factory,
    payments,
    admin,
    status,
):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id, status=status, address=ADDRESS)

    r = await _cancel(admin_api, admin, order_id)

    assert r.status_code == 409
    assert r.json()["code"] == "invalid_status_transition"
    hinted = "hãy dùng chức năng hoàn tiền" in r.json()["message"]
    assert hinted == (status in ("paid", "processing"))
    assert (payments.retrieved, payments.expired) == ([], [])
    assert await count(session_factory, "order_status_history") == 0


async def test_unknown_order_is_404(admin_api, admin):  # noqa: F811
    r = await _cancel(admin_api, admin, 999)

    assert r.status_code == 404
    assert r.json()["code"] == "order_not_found"


async def test_customer_paid_first(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,
):
    payments.pay("cs_test_fake_1")

    r = await _cancel(admin_api, admin, order["id"])

    assert r.status_code == 409
    assert r.json()["code"] == "invalid_status_transition"
    assert "hoàn tiền" in r.json()["message"]
    assert await _state(session_factory) == [("paid", "paid")]
    assert await catalog.stock(order["variant"]) == 3
    assert mails == [(order["id"], "order_paid")]


async def test_paid_with_wrong_amount(
    admin_api,  # noqa: F811
    session_factory,
    payments,
    admin,
    order,
    mails,
):
    payments.pay("cs_test_fake_1")
    session = payments.sessions["cs_test_fake_1"]
    payments.sessions["cs_test_fake_1"] = type(session)(
        **{**session.__dict__, "amount_total": 1_000}
    )

    r = await _cancel(admin_api, admin, order["id"])

    assert r.status_code == 409
    assert "Stripe Dashboard" in r.json()["message"]
    assert await _state(session_factory) == [("pending_payment", "review")]
    assert mails == []


async def test_stripe_down_is_502(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    caplog,
):
    payments.error = PaymentProviderError(f"Invalid email: {CHECKOUT_BODY['contact_email']}")

    with caplog.at_level(logging.WARNING, logger="app.modules.orders"):
        r = await _cancel(admin_api, admin, order["id"])

    assert r.status_code == 502
    assert r.json()["code"] == "payment_provider_error"
    assert await _state(session_factory) == [("pending_payment", "pending")]
    assert await catalog.stock(order["variant"]) == 3
    assert CHECKOUT_BODY["contact_email"] not in caplog.text


async def test_no_key_is_503(admin_api, session_factory, admin, order):  # noqa: F811
    app.dependency_overrides.pop(get_optional_payment_provider)
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_secret_key="")
    try:
        r = await _cancel(admin_api, admin, order["id"])
    finally:
        app.dependency_overrides.pop(get_settings)

    assert r.status_code == 503
    assert r.json()["code"] == "payment_not_configured"
    assert await _state(session_factory) == [("pending_payment", "pending")]
