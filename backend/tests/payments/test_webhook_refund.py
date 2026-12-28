"""`refund.created`, `refund.updated` and `refund.failed` (#67, AC49, AC50, AC54)."""

import pytest
from sqlalchemy import text

from app.modules.orders.refund_service import RefundService
from tests.orders.admin_helpers import admin_api, make_admin  # noqa: F401
from tests.orders.conftest import payments  # noqa: F401
from tests.orders.refund_helpers import (
    TOTAL,
    PaidOrder,
    moves,
    paid_order,
    refund,
    refund_key,
    refund_state,
)

from .conftest import event, fetch_all


def refund_event(
    intent: str,
    type_: str = "refund.updated",
    *,
    status: str = "succeeded",
    refund_id: str = "re_test_fake_1",
    amount: int = TOTAL,
    key: str | None = None,
    event_id: str | None = None,
) -> dict:
    """The parts of a Refund object the webhook reads. Without `key`: made on the Dashboard."""
    obj = {
        "id": refund_id,
        "object": "refund",
        "status": status,
        "amount": amount,
        "payment_intent": intent,
        "metadata": {} if key is None else {"refund_key": key},
    }
    return event(type_, obj, event_id)


@pytest.fixture
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


@pytest.fixture
async def order(admin_api, session_factory, catalog, mails) -> PaidOrder:  # noqa: F811
    paid = await paid_order(admin_api, session_factory, catalog)
    mails.clear()
    return paid


@pytest.fixture
async def pending(admin_api, session_factory, payments, admin, order) -> PaidOrder:  # noqa: F811
    """`order` after a refund click that Stripe answered with `pending`."""
    payments.refund_status = "pending"
    assert (await refund(admin_api, admin, order.id)).status_code == 200
    return order


@pytest.fixture
async def key(session_factory, pending) -> str:
    return await refund_key(session_factory, pending.id)


async def _assert_refunded_once(session_factory, catalog, order: PaidOrder, mails) -> None:  # noqa: F811
    assert await refund_state(session_factory, order.id) == (
        "refunded",
        "refunded",
        None,
        "re_test_fake_1",
        True,
        True,
    )
    assert await catalog.stock(order.variant) == 5
    assert await moves(session_factory, order.id) == [
        ("paid", "refunding"),
        ("refunding", "refunded"),
    ]
    assert mails == [(order.id, "order_refunded")]


async def _assert_back_to_paid(session_factory, catalog, order: PaidOrder, mails) -> None:  # noqa: F811
    assert await refund_state(session_factory, order.id) == (
        "paid",
        "paid",
        None,
        "re_test_fake_1",
        False,
        False,
    )
    assert await catalog.stock(order.variant) == 3
    assert await moves(session_factory, order.id) == [
        ("paid", "refunding"),
        ("refunding", "paid"),
    ]
    assert mails == []


@pytest.mark.parametrize("same_event", [False, True], ids=["two events", "redelivery"])
async def test_pending_then_succeeded_twice(
    send,
    session_factory,
    catalog,
    pending,
    key,
    mails,  # noqa: F811
    same_event,
):
    first = refund_event(pending.intent, key=key)
    second = first if same_event else refund_event(pending.intent, key=key)

    for payload in (first, second):
        assert (await send(payload)).status_code == 200

    await _assert_refunded_once(session_factory, catalog, pending, mails)
    assert await fetch_all(
        session_factory,
        "SELECT changed_by FROM order_status_history WHERE to_status = 'refunded'",
    ) == [(None,)]


async def test_created_event_rescues_a_timed_out_refund(
    send,
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,  # noqa: F811
    admin,
    order,
    mails,  # noqa: F811
):
    payments.lose_answer = True
    assert (await refund(admin_api, admin, order.id)).status_code == 502
    key = await refund_key(session_factory, order.id)

    r = await send(refund_event(order.intent, "refund.created", key=key))

    assert r.status_code == 200, r.text
    await _assert_refunded_once(session_factory, catalog, order, mails)


async def test_pending_event_stores_the_refund_id(
    send,
    session_factory,
    admin,
    order,
):
    async with session_factory() as s:
        await RefundService(s).start(order.id, admin)

    r = await send(refund_event(order.intent, "refund.created", status="pending"))

    assert r.status_code == 200
    state = await refund_state(session_factory, order.id)
    assert (state[0], state[3]) == ("refunding", "re_test_fake_1")


@pytest.mark.parametrize("answer", ["failed", "canceled"])
async def test_failed_events_go_back_once(
    send,
    session_factory,
    catalog,
    pending,
    key,
    mails,  # noqa: F811
    answer,
):
    for type_ in ("refund.failed", "refund.updated"):
        r = await send(refund_event(pending.intent, type_, status=answer, key=key))
        assert r.status_code == 200

    await _assert_back_to_paid(session_factory, catalog, pending, mails)


async def test_failed_after_refunded_needs_a_person(
    send,
    session_factory,
    catalog,
    pending,
    key,
    mails,  # noqa: F811
    caplog,
):
    await send(refund_event(pending.intent, key=key))

    r = await send(refund_event(pending.intent, "refund.failed", status="failed", key=key))

    assert r.status_code == 200
    state = await refund_state(session_factory, pending.id)
    assert state[:3] == ("refunded", "review", "refund_failed_after_refunded")
    assert await catalog.stock(pending.variant) == 5
    assert mails == [(pending.id, "order_refunded")]
    assert any(r.levelname == "ERROR" for r in caplog.records)


async def test_late_success_after_a_failure_changes_nothing(
    send,
    session_factory,
    catalog,
    pending,
    key,
    mails,  # noqa: F811
):
    await send(refund_event(pending.intent, "refund.failed", status="failed", key=key))

    r = await send(refund_event(pending.intent, key=key))

    assert r.status_code == 200
    await _assert_back_to_paid(session_factory, catalog, pending, mails)


@pytest.mark.parametrize("answer", ["succeeded", "failed"])
async def test_events_of_an_old_attempt_leave_the_new_one(
    send,
    session_factory,
    catalog,
    admin,
    pending,
    key,
    mails,  # noqa: F811
    answer,
):
    await send(refund_event(pending.intent, "refund.failed", status="failed", key=key))
    async with session_factory() as s:
        await RefundService(s).start(pending.id, admin)

    r = await send(refund_event(pending.intent, status=answer, key=key))

    assert r.status_code == 200
    state = await refund_state(session_factory, pending.id)
    assert state == ("refunding", "paid", None, None, True, False)
    assert await catalog.stock(pending.variant) == 3
    assert mails == []


async def test_other_amount_needs_a_person(send, session_factory, catalog, order, mails):  # noqa: F811
    r = await send(refund_event(order.intent, "refund.created", amount=100_000))

    assert r.status_code == 200
    state = await refund_state(session_factory, order.id)
    assert state[:3] == ("paid", "review", "refund_mismatch")
    assert await catalog.stock(order.variant) == 3
    assert mails == []


async def test_full_refund_made_outside_needs_a_person(
    send,
    session_factory,
    catalog,
    order,
    mails,  # noqa: F811
):
    r = await send(refund_event(order.intent, "refund.created"))

    assert r.status_code == 200
    state = await refund_state(session_factory, order.id)
    assert state[:3] == ("paid", "review", "refund_mismatch")
    assert await catalog.stock(order.variant) == 3
    assert mails == []


@pytest.mark.parametrize("intent", ["pi_unknown", None])
async def test_unknown_payment_intent_changes_nothing(send, session_factory, order, intent):
    r = await send(refund_event(intent, "refund.created"))

    assert r.status_code == 200
    state = await refund_state(session_factory, order.id)
    assert state[:3] == ("paid", "paid", None)
    async with session_factory() as s:
        assert await s.scalar(text("SELECT count(*) FROM stripe_events")) == 1
