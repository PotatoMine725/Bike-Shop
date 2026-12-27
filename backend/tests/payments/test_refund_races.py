"""Refunds racing each other (#67, AC52). Every request has its own DB connection, so they
really run in parallel. Stock comes back exactly once."""

import asyncio

import pytest

from app.modules.orders.refund_service import RefundService
from app.modules.payments.provider import PaymentProviderError
from tests.orders.admin_helpers import admin_api, make_admin  # noqa: F401
from tests.orders.conftest import fetch_all, payments  # noqa: F401
from tests.orders.refund_helpers import paid_order, refund, refund_key, refund_state

from .test_cancel_races import ROUNDS, _gather
from .test_webhook_refund import refund_event


@pytest.fixture
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


def _meet_at_stripe(payments, parties: int) -> None:  # noqa: F811
    """Holds the first `parties` provider calls until all of them are in flight."""
    barrier = asyncio.Barrier(parties)
    calls: list[int] = []

    async def wait() -> None:
        calls.append(1)
        if len(calls) <= parties:
            await barrier.wait()

    payments.during_call = wait


async def test_two_clicks_one_refund(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,  # noqa: F811
    admin,
    mails,  # noqa: F811
):
    for _ in range(ROUNDS):
        payments.during_call = None
        order = await paid_order(admin_api, session_factory, catalog)
        mails.clear()
        _meet_at_stripe(payments, 2)

        results = await _gather(
            refund(admin_api, admin, order.id), refund(admin_api, admin, order.id)
        )

        assert [r.status_code for r in results] == [200, 200], [r.text for r in results]
        assert len([x for x in payments.refunds if x.payment_intent_id == order.intent]) == 1
        assert (await refund_state(session_factory, order.id))[:2] == ("refunded", "refunded")
        assert await catalog.stock(order.variant) == 5
        assert mails == [(order.id, "order_refunded")]


def _supersede_at_create(session_factory, payments, order_id: int, admin_id: str) -> None:  # noqa: F811
    """While the request waits for `create_refund`, its attempt fails (as a webhook would
    report) and another click starts a new one."""
    calls: list[int] = []

    async def act() -> None:
        calls.append(1)
        if len(calls) != 2:  # list, then create
            return
        key = await refund_key(session_factory, order_id)
        async with session_factory() as s:
            service = RefundService(s)
            assert await service.revert(order_id, key, "re_old", None)
            await s.commit()
            await service.start(order_id, admin_id)

    payments.during_call = act


@pytest.mark.parametrize(
    "answer",
    [PaymentProviderError("no", kind="InvalidRequestError", rejected=True), None],
    ids=["rejection", "success"],
)
async def test_late_answer_does_not_touch_the_new_attempt(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,  # noqa: F811
    admin,
    mails,  # noqa: F811
    answer,
):
    order = await paid_order(admin_api, session_factory, catalog)
    mails.clear()
    payments.fail_refund = answer
    _supersede_at_create(session_factory, payments, order.id, admin)

    await asyncio.wait_for(refund(admin_api, admin, order.id), 30)

    state = await refund_state(session_factory, order.id)
    assert (state[0], state[4]) == ("refunding", True)
    assert await catalog.stock(order.variant) == 3
    assert mails == []


async def test_webhook_lands_while_the_request_is_at_stripe(
    admin_api,  # noqa: F811
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
    admin,
    mails,  # noqa: F811
):
    order = await paid_order(admin_api, session_factory, catalog)
    mails.clear()
    calls: list[int] = []

    async def notify_first() -> None:
        calls.append(1)
        if len(calls) == 2:  # list, then create
            key = await refund_key(session_factory, order.id)
            r = await send(refund_event(order.intent, "refund.created", key=key))
            assert r.status_code == 200

    payments.during_call = notify_first

    r = await asyncio.wait_for(refund(admin_api, admin, order.id), 30)

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "refunded"
    assert await catalog.stock(order.variant) == 5
    assert mails == [(order.id, "order_refunded")]
    # The webhook got there first (no user behind it); the request then changed nothing.
    assert await fetch_all(
        session_factory,
        "SELECT changed_by FROM order_status_history "
        "WHERE order_id = :o AND to_status = 'refunded'",
        o=order.id,
    ) == [(None,)]
