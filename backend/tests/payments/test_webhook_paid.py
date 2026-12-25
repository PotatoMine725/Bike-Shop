"""`checkout.session.completed` marks the order paid (#64, AC26, AC28, AC29)."""

import pytest

from .conftest import (
    cart_rows,
    checkout_session,
    count,
    event,
    fetch_all,
    make_user,
    order_state,
    order_with_session,
    put_line,
)

TOTAL = 1_150_000  # insert_order's default: 1.000.000 + 150.000 shipping


async def _history(session_factory, order_id):
    return await fetch_all(
        session_factory,
        "SELECT from_status, to_status, changed_by FROM order_status_history "
        "WHERE order_id = :o ORDER BY id",
        o=order_id,
    )


async def test_paid_order(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    bought, other = await catalog.variant(stock=5), await catalog.variant(stock=5)
    partly, added_later = await catalog.variant(stock=5), await catalog.variant(stock=5)
    order_id = await order_with_session(
        session_factory, user_id, "cs_test_1", items=[(bought, 2), (partly, 1)]
    )
    # The cart still holds what was ordered, plus what the customer did after ordering.
    await put_line(session_factory, user_id, bought, 2)
    await put_line(session_factory, user_id, partly, 3)
    await put_line(session_factory, user_id, added_later, 1)
    other_user = await make_user(session_factory)
    await put_line(session_factory, other_user, bought, 4)
    stock_before = [await catalog.stock(v) for v in (bought, other, partly, added_later)]

    r = await send(
        event(
            "checkout.session.completed",
            checkout_session("cs_test_1", order_id, TOTAL, payment_intent="pi_test_42"),
        )
    )

    assert r.status_code == 200, r.text
    assert r.json() == {"received": True}
    assert await order_state(session_factory, order_id) == (
        "paid",
        "paid",
        None,
        "pi_test_42",
        True,
    )
    assert (await _history(session_factory, order_id))[-1] == ("pending_payment", "paid", None)
    assert await count(session_factory, "stripe_events") == 1
    assert sorted(await cart_rows(session_factory), key=str) == sorted(
        [(user_id, partly, 2), (user_id, added_later, 1), (other_user, bought, 4)], key=str
    )
    # Stock was taken at checkout; payment does not touch it.
    assert [await catalog.stock(v) for v in (bought, other, partly, added_later)] == stock_before
    assert mails == [(order_id, "order_paid")]


async def test_paid_order_with_no_cart(send, session_factory, catalog, mails):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])

    r = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    assert await cart_rows(session_factory) == []
    assert mails == [(order_id, "order_paid")]


async def test_mail_is_queued_after_commit(send, session_factory, monkeypatch):
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.modules.orders import notify

    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1")
    steps: list = []
    real_commit = AsyncSession.commit

    async def commit(self):
        await real_commit(self)
        steps.append("commit")

    monkeypatch.setattr(AsyncSession, "commit", commit)
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: steps.append((o, k)))

    r = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )

    assert r.status_code == 200, r.text
    # Test helpers commit too; what matters is the mail comes after the webhook's commit.
    assert steps[-2:] == ["commit", (order_id, "order_paid")]
    assert steps.count((order_id, "order_paid")) == 1


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"amount": TOTAL - 1}, "amount_mismatch"),
        ({"currency": "usd"}, "currency_mismatch"),
        ({"payment_status": "unpaid"}, "payment_status_mismatch"),
        ({"order_id": 999_999}, "order_mismatch"),
    ],
)
async def test_mismatch_goes_to_review(send, session_factory, catalog, mails, change, reason):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1", items=[(v, 1)])
    await put_line(session_factory, user_id, v, 1)
    args = {"amount": TOTAL, "order_id": order_id, **change}
    obj = checkout_session(
        "cs_test_1",
        args.pop("order_id"),
        args.pop("amount"),
        **args,
    )

    r = await send(event("checkout.session.completed", obj))

    assert r.status_code == 200, r.text
    assert await order_state(session_factory, order_id) == (
        "pending_payment",
        "review",
        reason,
        None,
        False,
    )
    assert len(await _history(session_factory, order_id)) == 0
    assert await cart_rows(session_factory) == [(user_id, v, 1)]
    assert await catalog.stock(v) == 5
    assert await count(session_factory, "stripe_events") == 1
    assert mails == []


async def test_unknown_session_is_ignored(send, session_factory, mails):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_mine")

    r = await send(
        event(
            "checkout.session.completed",
            # Same order id, but another machine's session (shared Stripe test account).
            checkout_session("cs_test_someone_else", order_id, TOTAL),
        )
    )

    assert r.status_code == 200, r.text
    assert await order_state(session_factory, order_id) == (
        "pending_payment",
        "pending",
        None,
        None,
        False,
    )
    assert await count(session_factory, "stripe_events") == 1
    assert mails == []


async def test_unhandled_event_type_is_recorded_and_ignored(send, session_factory, mails):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1")

    r = await send(
        event(
            "checkout.session.async_payment_succeeded",
            checkout_session("cs_test_1", order_id, TOTAL),
        )
    )

    assert r.status_code == 200, r.text
    assert (await order_state(session_factory, order_id))[:2] == ("pending_payment", "pending")
    assert await fetch_all(session_factory, "SELECT type FROM stripe_events") == [
        ("checkout.session.async_payment_succeeded",)
    ]
    assert mails == []


async def test_already_paid_order_is_left_alone(send, session_factory, mails):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1")
    first = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )
    assert first.status_code == 200

    # A different event id for the same payment (e.g. the reconcile job got there first).
    r = await send(
        event(
            "checkout.session.completed",
            checkout_session("cs_test_1", order_id, TOTAL, payment_intent="pi_test_other"),
        )
    )

    assert r.status_code == 200, r.text
    assert await order_state(session_factory, order_id) == ("paid", "paid", None, "pi_test_1", True)
    assert len(await _history(session_factory, order_id)) == 1
    assert mails == [(order_id, "order_paid")]


async def test_valid_payment_after_a_review_clears_the_reason(send, session_factory, mails):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_1")
    wrong = checkout_session("cs_test_1", order_id, TOTAL - 1)
    assert (await send(event("checkout.session.completed", wrong))).status_code == 200
    assert (await order_state(session_factory, order_id))[1:3] == ("review", "amount_mismatch")

    r = await send(
        event("checkout.session.completed", checkout_session("cs_test_1", order_id, TOTAL))
    )

    assert r.status_code == 200, r.text
    assert await order_state(session_factory, order_id) == ("paid", "paid", None, "pi_test_1", True)
    assert mails == [(order_id, "order_paid")]
