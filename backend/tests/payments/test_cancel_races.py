"""The customer's cancel, the expiry job and the webhooks racing for one order (#65, AC35, AC39).
Every request has its own DB connection (NullPool), so they really run in parallel. Stock comes
back exactly once, and a paid order is never cancelled."""

import asyncio

from sqlalchemy import text

from app.workers.order_tasks import expire_overdue
from tests.orders.conftest import CHECKOUT_BODY, auth, payments, put_line  # noqa: F401

from .conftest import checkout_session, event, fetch_all, make_user

TOTAL = 1_150_000
TIMEOUT = 30
ROUNDS = 5


async def _order(api, session_factory, catalog) -> dict:
    """An order made by checkout for 2 of a variant with 5 in stock, then made overdue so the
    job takes it too."""
    user_id = await make_user(session_factory)
    variant = await catalog.variant(price=500_000, stock=5)
    await put_line(session_factory, user_id, variant, 2)
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))
    assert r.status_code == 201, r.text
    code = r.json()["code"]
    async with session_factory() as s:
        order_id = await s.scalar(
            text(
                "UPDATE orders SET expires_at = now() - interval '10 minutes' "
                "WHERE code = :c RETURNING id"
            ),
            {"c": code},
        )
        session_id = await s.scalar(
            text("SELECT stripe_session_id FROM payments WHERE order_id = :o"), {"o": order_id}
        )
        await s.commit()
    return {
        "id": order_id,
        "code": code,
        "user": user_id,
        "variant": variant,
        "session": session_id,
    }


def _cancel(api, order: dict):
    return api.post(f"/api/orders/{order['code']}/cancel", headers=auth(order["user"]))


def _webhook(order: dict, type_: str) -> dict:
    paid = type_ == "completed"
    obj = checkout_session(
        order["session"],
        order["id"],
        TOTAL,
        payment_status="paid" if paid else "unpaid",
        status="complete" if paid else "expired",
        payment_intent=f"pi_{order['id']}" if paid else None,
    )
    return event(f"checkout.session.{type_}", obj)


def _meet_at_expiry(payments, parties: int) -> None:  # noqa: F811
    """Holds every expiry until `parties` of them are in flight: all of them have then seen the
    order waiting for payment."""
    barrier = asyncio.Barrier(parties)

    async def wait(_session_id: str) -> None:
        await barrier.wait()

    payments.before_expire = wait


async def _gather(*aws):
    return await asyncio.wait_for(asyncio.gather(*aws), TIMEOUT)


async def _assert_cancelled_once(session_factory, catalog, order: dict) -> None:
    assert await fetch_all(
        session_factory,
        "SELECT o.status, p.status FROM orders o JOIN payments p ON p.order_id = o.id "
        "WHERE o.id = :o",
        o=order["id"],
    ) == [("cancelled", "cancelled")]
    assert await _changes(session_factory, order) == ["cancelled"]
    assert await catalog.stock(order["variant"]) == 5


async def _assert_paid(session_factory, catalog, order: dict) -> None:
    assert await fetch_all(
        session_factory,
        "SELECT o.status, p.status, p.review_reason FROM orders o "
        "JOIN payments p ON p.order_id = o.id WHERE o.id = :o",
        o=order["id"],
    ) == [("paid", "paid", None)]
    assert await _changes(session_factory, order) == ["paid"]
    assert await catalog.stock(order["variant"]) == 3


async def _changes(session_factory, order: dict) -> list[str]:
    rows = await fetch_all(
        session_factory,
        "SELECT to_status FROM order_status_history "
        "WHERE order_id = :o AND from_status IS NOT NULL",
        o=order["id"],
    )
    return [r[0] for r in rows]


async def test_paid_webhook_lands_while_cancel_is_at_stripe(
    api,
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
    mails,  # noqa: F811
):
    order = await _order(api, session_factory, catalog)

    async def pay_and_notify() -> None:
        payments.during_call = None
        payments.pay(order["session"])
        assert (await send(_webhook(order, "completed"))).status_code == 200

    payments.during_call = pay_and_notify

    r = await asyncio.wait_for(_cancel(api, order), TIMEOUT)

    assert (r.status_code, r.json()["code"]) == (409, "order_already_paid")
    assert payments.expired == []
    await _assert_paid(session_factory, catalog, order)
    assert mails == [(order["id"], "order_paid")]


async def test_cancel_and_paid_webhook_at_once(
    api,
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
    mails,  # noqa: F811
):
    for _ in range(ROUNDS):
        order = await _order(api, session_factory, catalog)
        payments.pay(order["session"])

        cancel, hook = await _gather(_cancel(api, order), send(_webhook(order, "completed")))

        assert hook.status_code == 200
        assert cancel.status_code == 409, cancel.text
        # not_cancellable when the webhook had committed before the cancel looked at the order.
        assert cancel.json()["code"] in ("order_already_paid", "order_not_cancellable")
        await _assert_paid(session_factory, catalog, order)
        assert mails == [(order["id"], "order_paid")]
        mails.clear()


async def test_expired_webhook_beats_the_cancel_that_caused_it(
    api,
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
):
    order = await _order(api, session_factory, catalog)

    async def notify_first(_session_id: str) -> None:
        assert (await send(_webhook(order, "expired"))).status_code == 200

    payments.before_expire = notify_first

    r = await asyncio.wait_for(_cancel(api, order), TIMEOUT)

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "cancelled"
    await _assert_cancelled_once(session_factory, catalog, order)


async def test_double_cancel(api, session_factory, catalog, payments):  # noqa: F811
    for _ in range(ROUNDS):
        order = await _order(api, session_factory, catalog)
        _meet_at_expiry(payments, 2)

        results = await _gather(_cancel(api, order), _cancel(api, order))

        assert [r.status_code for r in results] == [200, 200]
        await _assert_cancelled_once(session_factory, catalog, order)


async def test_cancel_and_expiry_job_at_once(api, session_factory, catalog, payments):  # noqa: F811
    for _ in range(ROUNDS):
        order = await _order(api, session_factory, catalog)
        _meet_at_expiry(payments, 2)

        cancel, settled = await _gather(
            _cancel(api, order), expire_overdue(session_factory, payments)
        )

        assert cancel.status_code == 200, cancel.text
        assert settled == 1
        await _assert_cancelled_once(session_factory, catalog, order)


async def test_cancel_job_and_expired_webhook_at_once(
    api,
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
):
    for _ in range(ROUNDS):
        order = await _order(api, session_factory, catalog)

        cancel, _, hook = await _gather(
            _cancel(api, order),
            expire_overdue(session_factory, payments),
            send(_webhook(order, "expired")),
        )

        # 409 when the order was already cancelled before the cancel looked at it.
        assert cancel.status_code in (200, 409), cancel.text
        assert hook.status_code == 200
        await _assert_cancelled_once(session_factory, catalog, order)


async def test_job_and_paid_webhook_at_once(
    api,
    send,
    session_factory,
    catalog,
    payments,  # noqa: F811
    mails,  # noqa: F811
):
    for _ in range(ROUNDS):
        order = await _order(api, session_factory, catalog)
        payments.pay(order["session"])

        _, hook = await _gather(
            expire_overdue(session_factory, payments), send(_webhook(order, "completed"))
        )

        assert hook.status_code == 200
        await _assert_paid(session_factory, catalog, order)
        assert mails == [(order["id"], "order_paid")]
        mails.clear()
