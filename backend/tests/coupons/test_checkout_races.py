"""Coupon uses under concurrency (#160): the last use goes to one customer, checkouts and
cancels do not deadlock, and racing cancels give a use back once.

Every request has its own DB connection (NullPool), so they really run in parallel."""

import asyncio

from sqlalchemy import text

from app.workers.order_tasks import expire_overdue
from tests.orders.conftest import auth, count, fetch_all
from tests.payments.conftest import (  # noqa: F401  (fixtures are found by name)
    checkout_session,
    event,
    mails,
    send,
    webhook_secret,
)

from .checkout_helpers import buyer, checkout
from .conftest import add_coupon, used_count

TIMEOUT = 30
STOCK = 100


async def wait_for_blocked(factory, n: int) -> None:
    """Returns once `n` backends of this DB wait on a lock."""
    async with asyncio.timeout(TIMEOUT):
        while True:
            async with factory() as s:
                waiting = await s.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
                    )
                )
            if waiting >= n:
                return
            await asyncio.sleep(0.05)


async def _gather(*aws):
    return await asyncio.wait_for(asyncio.gather(*aws, return_exceptions=True), TIMEOUT)


def _cancel(api, user_id: str, code: str):
    return api.post(f"/api/orders/{code}/cancel", headers=auth(user_id))


async def _place(api, factory, *lines: tuple[int, int]) -> tuple[str, str]:
    """A new customer's order with the coupon; returns (user id, order code)."""
    user_id = await buyer(factory, *lines)
    r = await checkout(api, user_id, "SALE10")
    assert r.status_code == 201, r.text
    return user_id, r.json()["code"]


async def test_last_use_goes_to_one_of_two_customers(api, session_factory, catalog):
    # Different variants, so the two checkouts do not wait for each other on stock.
    variants = [await catalog.variant(price=500_000, stock=5) for _ in range(2)]
    users = [await buyer(session_factory, (v, 2)) for v in variants]
    coupon_id = await add_coupon(session_factory, max_uses=1)

    async with session_factory() as holder:
        await holder.execute(
            text("SELECT id FROM coupons WHERE id = :id FOR UPDATE"), {"id": coupon_id}
        )
        requests = [asyncio.ensure_future(checkout(api, u, "SALE10")) for u in users]
        # Both have read a use left and now wait to take it.
        await wait_for_blocked(session_factory, 2)
        await holder.rollback()
    results = await _gather(*requests)

    assert sorted(r.status_code for r in results) == [201, 409], results
    loser = [r.status_code for r in results].index(409)
    assert results[loser].json()["code"] == "coupon_exhausted"
    assert await used_count(session_factory, coupon_id) == 1
    assert await catalog.stock(variants[loser]) == 5
    assert await catalog.stock(variants[1 - loser]) == 3
    assert await count(session_factory, "orders") == 1


async def test_checkouts_and_cancels_share_a_coupon_and_variants(api, session_factory, catalog):
    a = await catalog.variant(price=500_000, stock=STOCK)
    b = await catalog.variant(price=500_000, stock=STOCK)
    coupon_id = await add_coupon(session_factory, used_count=5)

    for _ in range(10):
        first = await _place(api, session_factory, (a, 1), (b, 1))
        second = await _place(api, session_factory, (b, 1), (a, 1))
        third = await buyer(session_factory, (a, 1), (b, 1))
        fourth = await buyer(session_factory, (b, 1), (a, 1))

        results = await _gather(
            checkout(api, third, "SALE10"),
            _cancel(api, *first),
            checkout(api, fourth, "SALE10"),
            _cancel(api, *second),
        )

        assert [getattr(r, "status_code", r) for r in results] == [201, 200, 201, 200]

    [(pending,)] = await fetch_all(
        session_factory, "SELECT count(*) FROM orders WHERE status = 'pending_payment'"
    )
    assert pending == 20
    assert await used_count(session_factory, coupon_id) == 5 + pending
    assert await catalog.stock(a) == STOCK - pending
    assert await catalog.stock(b) == STOCK - pending


async def test_cancel_job_and_webhook_at_once_return_one_use(
    api,
    send,  # noqa: F811
    session_factory,
    catalog,
    payments,
):
    variant = await catalog.variant(price=500_000, stock=5)
    coupon_id = await add_coupon(session_factory, used_count=5)

    for _ in range(5):
        user_id, code = await _place(api, session_factory, (variant, 2))
        async with session_factory() as s:
            order_id, total = (
                await s.execute(
                    text(
                        "UPDATE orders SET expires_at = now() - interval '10 minutes' "
                        "WHERE code = :c RETURNING id, total"
                    ),
                    {"c": code},
                )
            ).one()
            session_id = await s.scalar(
                text("SELECT stripe_session_id FROM payments WHERE order_id = :o"),
                {"o": order_id},
            )
            await s.commit()
        expired = checkout_session(
            session_id,
            order_id,
            total,
            payment_status="unpaid",
            status="expired",
            payment_intent=None,
        )

        cancel, job, hook = await _gather(
            _cancel(api, user_id, code),
            expire_overdue(session_factory, payments),
            send(event("checkout.session.expired", expired)),
        )

        # The cancel may lose to the other two and answer 409.
        assert cancel.status_code in (200, 409), cancel.text
        assert isinstance(job, int), job
        assert hook.status_code == 200
        assert await used_count(session_factory, coupon_id) == 5
        assert await catalog.stock(variant) == 5
