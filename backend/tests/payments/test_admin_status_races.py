"""Two admins, the customer and the webhooks racing for one order (#66). Every request has its
own DB connection, so they really run in parallel."""

import asyncio

import pytest

from tests.orders.admin_helpers import admin_api, make_admin  # noqa: F401
from tests.orders.conftest import ADDRESS, auth, payments  # noqa: F401

from .conftest import fetch_all, insert_order, make_user
from .test_cancel_races import (
    ROUNDS,
    _assert_cancelled_once,
    _cancel,
    _gather,
    _meet_at_expiry,
    _order,
    _webhook,
)


@pytest.fixture
async def admins(session_factory) -> tuple[str, str]:
    return await make_admin(session_factory), await make_admin(session_factory)


def _patch(api, admin: str, order_id: int, status: str):
    return api.patch(
        f"/api/admin/orders/{order_id}/status", json={"status": status}, headers=auth(admin)
    )


@pytest.mark.parametrize(
    ("current", "target", "mail_count"),
    [("paid", "processing", 0), ("processing", "shipping", 1)],
)
async def test_two_admins_one_wins(
    admin_api,  # noqa: F811
    session_factory,
    admins,
    mails,  # noqa: F811
    current,
    target,
    mail_count,
):
    for _ in range(ROUNDS):
        user_id = await make_user(session_factory)
        order_id = await insert_order(session_factory, user_id, status=current, address=ADDRESS)

        results = await _gather(*(_patch(admin_api, a, order_id, target) for a in admins))

        assert sorted(r.status_code for r in results) == [200, 409]
        assert await fetch_all(
            session_factory,
            "SELECT count(*) FROM order_status_history WHERE order_id = :o",
            o=order_id,
        ) == [(1,)]
        assert len(mails) == mail_count
        mails.clear()


async def test_two_admins_cancel_together(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,  # noqa: F811
    admins,
):
    for _ in range(ROUNDS):
        order = await _order(admin_api, session_factory, catalog)
        _meet_at_expiry(payments, 2)

        results = await _gather(*(_patch(admin_api, a, order["id"], "cancelled") for a in admins))

        assert sorted(r.status_code for r in results) == [200, 409]
        await _assert_cancelled_once(session_factory, catalog, order)


async def test_customer_cancels_first(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,  # noqa: F811
    admins,
):
    order = await _order(admin_api, session_factory, catalog)
    customer: list = []

    async def cancel_meanwhile(_session_id: str) -> None:
        payments.before_expire = None
        customer.append(await _cancel(admin_api, order))

    payments.before_expire = cancel_meanwhile

    r = await asyncio.wait_for(_patch(admin_api, admins[0], order["id"], "cancelled"), 30)

    assert [c.status_code for c in customer] == [200]
    assert r.status_code == 409, r.text
    await _assert_cancelled_once(session_factory, catalog, order)


async def test_expired_webhook_wins(
    admin_api,  # noqa: F811
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
    admins,
):
    order = await _order(admin_api, session_factory, catalog)

    async def notify_first(_session_id: str) -> None:
        assert (await send(_webhook(order, "expired"))).status_code == 200

    payments.before_expire = notify_first

    r = await asyncio.wait_for(_patch(admin_api, admins[0], order["id"], "cancelled"), 30)

    assert r.status_code == 200, r.text
    await _assert_cancelled_once(session_factory, catalog, order)
