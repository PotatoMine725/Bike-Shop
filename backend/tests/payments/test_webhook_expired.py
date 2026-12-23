"""`checkout.session.expired` cancels the order and returns its stock once; a payment arriving
after that never brings the order back (#64, AC30, AC31)."""

from .conftest import (
    checkout_session,
    count,
    event,
    fetch_all,
    make_user,
    order_state,
    order_with_session,
)

TOTAL = 1_150_000


def _expired(order_id: int, event_id: str | None = None) -> dict:
    obj = checkout_session("cs_test_1", order_id, TOTAL, payment_status="unpaid", status="expired")
    return event("checkout.session.expired", {**obj, "payment_intent": None}, event_id)


async def _cancellations(session_factory, order_id: int) -> int:
    [(n,)] = await fetch_all(
        session_factory,
        "SELECT count(*) FROM order_status_history WHERE order_id = :o AND to_status = 'cancelled'",
        o=order_id,
    )
    return n


async def test_expired_cancels_and_restocks_once(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    a, b = await catalog.variant(stock=3), await catalog.variant(stock=0)
    order_id = await order_with_session(
        session_factory, user_id, "cs_test_1", items=[(a, 2), (b, 1)]
    )
    delivery = _expired(order_id)

    r = await send(delivery)

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("cancelled", "cancelled")
    assert (await catalog.stock(a), await catalog.stock(b)) == (5, 1)
    assert await _cancellations(session_factory, order_id) == 1

    again = await send(delivery)  # same event delivered again
    another = await send(_expired(order_id))  # another event for the same session

    assert (again.status_code, another.status_code) == (200, 200)
    assert (await catalog.stock(a), await catalog.stock(b)) == (5, 1)
    assert await _cancellations(session_factory, order_id) == 1
    assert await count(session_factory, "stripe_events") == 2
    assert mails == []


async def test_expired_for_paid_order_changes_nothing(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])
    paid = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )
    assert paid.status_code == 200

    r = await send(_expired(order_id))

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await catalog.stock(v) == 3
    assert mails == [(order_id, "order_paid")]


async def test_expired_for_unknown_session_is_ignored(send, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_mine", items=[(v, 1)])

    r = await send(_expired(order_id))  # session cs_test_1 is not ours

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("pending_payment", "pending")
    assert await catalog.stock(v) == 3
    assert await count(session_factory, "stripe_events") == 1


async def test_paid_after_cancel_goes_to_review(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 2)])
    assert (await send(_expired(order_id))).status_code == 200
    assert await catalog.stock(v) == 5

    r = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )

    assert r.status_code == 200, r.text
    assert await order_state(session_factory, order_id) == (
        "cancelled",
        "review",
        "paid_after_cancel",
        None,
        False,
    )
    assert await catalog.stock(v) == 5
    assert await _cancellations(session_factory, order_id) == 1
    assert mails == []
