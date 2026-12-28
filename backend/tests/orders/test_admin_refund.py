"""`POST /api/admin/orders/{id}/refund` when Stripe answers (#67, AC48, AC49, AC51)."""

import pytest
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.payments.deps import get_payment_provider
from tests.payments.conftest import mails  # noqa: F401

from .admin_helpers import admin_api, make_admin  # noqa: F401
from .conftest import ADDRESS, fetch_all, insert_order, make_user
from .refund_helpers import (
    moves,
    paid_order,
    refund,
    refund_key,
    refund_state,
)


@pytest.fixture
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


@pytest.mark.parametrize("status", ["paid", "processing"])
async def test_refund_succeeds(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    mails,  # noqa: F811
    status,
):
    order = await paid_order(admin_api, session_factory, catalog, status=status)
    mails.clear()

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["status"], body["payment"]["status"]) == ("refunded", "refunded")
    assert body["payment"]["stripe_refund_id"] == "re_test_fake_1"
    assert body["payment"]["refunded_at"] is not None
    assert await catalog.stock(order.variant) == 5
    assert mails == [(order.id, "order_refunded")]
    key = await refund_key(session_factory, order.id)
    assert payments.refund_requests == [
        (
            order.intent,
            {"order_id": str(order.id), "order_code": order.code, "refund_key": key},
            key,
        )
    ]
    assert (await moves(session_factory, order.id))[-2:] == [
        (status, "refunding"),
        ("refunding", "refunded"),
    ]
    assert await fetch_all(
        session_factory,
        "SELECT DISTINCT changed_by FROM order_status_history "
        "WHERE order_id = :o AND to_status IN ('refunding', 'refunded')",
        o=order.id,
    ) == [(admin,)]


@pytest.mark.parametrize("answer", ["pending", "requires_action"])
async def test_pending_refund_stays_refunding(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    mails,  # noqa: F811
    answer,
):
    order = await paid_order(admin_api, session_factory, catalog)
    payments.refund_status = answer
    mails.clear()

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "refunding"
    assert await refund_state(session_factory, order.id) == (
        "refunding",
        "paid",
        None,
        "re_test_fake_1",
        True,
        False,
    )
    assert await catalog.stock(order.variant) == 3
    assert mails == []


@pytest.mark.parametrize(
    "status", ["pending_payment", "shipping", "delivered", "cancelled", "refunded"]
)
async def test_not_refundable(
    admin_api,  # noqa: F811
    session_factory,
    payments,
    admin,
    status,
):
    user_id = await make_user(session_factory)
    order_id = await insert_order(
        session_factory, user_id, status=status, address=ADDRESS, payment_status="paid"
    )
    async with session_factory() as s:
        await s.execute(
            text("UPDATE payments SET stripe_payment_intent_id = 'pi_x' WHERE order_id = :o"),
            {"o": order_id},
        )
        await s.commit()

    r = await refund(admin_api, admin, order_id)

    assert (r.status_code, r.json()["code"]) == (409, "order_not_refundable")
    assert payments.listed == [] and payments.refund_requests == []
    assert (await refund_state(session_factory, order_id))[0] == status


async def test_paid_without_payment_intent(
    admin_api,  # noqa: F811
    session_factory,
    payments,
    admin,
):
    user_id = await make_user(session_factory)
    order_id = await insert_order(
        session_factory, user_id, status="paid", address=ADDRESS, payment_status="paid"
    )

    r = await refund(admin_api, admin, order_id)

    assert (r.status_code, r.json()["code"]) == (409, "order_not_refundable")
    assert payments.listed == []
    assert await refund_state(session_factory, order_id) == (
        "paid",
        "paid",
        None,
        None,
        False,
        False,
    )


async def test_no_transaction_open_while_calling_stripe(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
):
    order = await paid_order(admin_api, session_factory, catalog)
    calls: list[str] = []

    async def lock_everything() -> None:
        async with session_factory() as s:
            for table in ("orders", "payments", "product_variants"):
                await s.execute(text(f"SELECT id FROM {table} FOR UPDATE NOWAIT"))
            await s.rollback()
        calls.append("checked")

    payments.during_call = lock_everything

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert calls == ["checked", "checked"]  # list, then create


async def test_unknown_order_404(admin_api, admin, payments):  # noqa: F811
    r = await refund(admin_api, admin, 999)

    assert (r.status_code, r.json()["code"]) == (404, "order_not_found")
    assert payments.listed == []


async def test_no_key_503(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    admin,
    monkeypatch,
):
    order = await paid_order(admin_api, session_factory, catalog)
    monkeypatch.delitem(app.dependency_overrides, get_payment_provider)
    monkeypatch.setitem(
        app.dependency_overrides, get_settings, lambda: Settings(stripe_secret_key="")
    )

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (503, "payment_not_configured")
    assert (await refund_state(session_factory, order.id))[0] == "paid"


async def test_deleted_variant_still_refunds(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    admin,
):
    order = await paid_order(admin_api, session_factory, catalog)
    async with session_factory() as s:
        await s.execute(
            text("UPDATE order_items SET variant_id = NULL WHERE order_id = :o"), {"o": order.id}
        )
        await s.commit()

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "refunded"
    assert await catalog.stock(order.variant) == 3
