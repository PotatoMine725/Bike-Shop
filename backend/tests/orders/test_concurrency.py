"""Checkout under concurrency. Every request has its own DB connection (NullPool), so requests
run truly in parallel. Lock order: cart, then variants by ascending id."""

import asyncio

import httpx
from sqlalchemy import text

from .conftest import CHECKOUT_BODY, auth, count, make_user, put_line

TIMEOUT = 30


async def _checkout(api, user_id):
    return await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=auth(user_id))


def _outcome(result) -> tuple:
    """(status, error code) of a response; the repr of an exception raised by the app."""
    if not isinstance(result, httpx.Response):
        return (repr(result),)
    code = result.json().get("code") if result.status_code >= 400 else None
    return (result.status_code, code)


async def _gather(*requests):
    return await asyncio.wait_for(asyncio.gather(*requests, return_exceptions=True), TIMEOUT)


async def _wait_until_blocked(session_factory) -> None:
    """Returns once some backend of this DB waits on a lock (fails after TIMEOUT)."""
    async with asyncio.timeout(TIMEOUT):
        while True:
            async with session_factory() as s:
                waiting = await s.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
                    )
                )
            if waiting:
                return
            await asyncio.sleep(0.05)


async def test_two_users_race_for_last_item(api, session_factory, catalog):
    for _ in range(5):
        v = await catalog.variant(stock=1)
        users = [await make_user(session_factory) for _ in range(2)]
        for user_id in users:
            await put_line(session_factory, user_id, v, 1)

        results = await _gather(*(_checkout(api, u) for u in users))

        assert sorted(map(_outcome, results), key=str) == [
            (201, None),
            (409, "insufficient_stock"),
        ]
        assert await catalog.stock(v) == 0
    assert await count(session_factory, "orders") == 5


async def test_double_click_creates_one_order(api, session_factory, catalog):
    for round_ in range(5):
        user_id = await make_user(session_factory)
        v = await catalog.variant(stock=10)
        await put_line(session_factory, user_id, v, 2)

        results = await _gather(_checkout(api, user_id), _checkout(api, user_id))

        assert sorted(map(_outcome, results), key=str) == [
            (201, None),
            (409, "pending_order_exists"),
        ]
        assert await catalog.stock(v) == 8
        assert await count(session_factory, "orders") == round_ + 1


async def test_checkout_waits_for_cart_lock(api, session_factory, catalog):
    """A cart write in progress (e.g. PATCH /cart/items) finishes before checkout reads the
    cart, so the order has what the customer last saw."""
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    await put_line(session_factory, user_id, v, 1)

    async with session_factory() as holder:
        await holder.execute(
            text("SELECT id FROM carts WHERE user_id = :u FOR UPDATE"), {"u": user_id}
        )
        await holder.execute(text("UPDATE cart_items SET quantity = 3"))
        request = asyncio.create_task(_checkout(api, user_id))
        try:
            await _wait_until_blocked(session_factory)
            assert not request.done()
            await holder.commit()
        except BaseException:
            request.cancel()
            raise

    r = await asyncio.wait_for(request, TIMEOUT)
    assert r.status_code == 201, r.text
    assert r.json()["items"][0]["quantity"] == 3
    assert await catalog.stock(v) == 7


async def test_checkout_rechecks_stock_after_variant_lock(api, session_factory, catalog):
    """Stock is read under the variant lock: a sale committed meanwhile is seen."""
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=1)
    await put_line(session_factory, user_id, v, 1)

    async with session_factory() as holder:
        await holder.execute(
            text("SELECT id FROM product_variants WHERE id = :v FOR UPDATE"), {"v": v}
        )
        await holder.execute(text("UPDATE product_variants SET stock = 0 WHERE id = :v"), {"v": v})
        request = asyncio.create_task(_checkout(api, user_id))
        try:
            await _wait_until_blocked(session_factory)
            await holder.commit()
        except BaseException:
            request.cancel()
            raise

    r = await asyncio.wait_for(request, TIMEOUT)
    assert _outcome(r) == (409, "insufficient_stock")
    assert await catalog.stock(v) == 0
    assert await count(session_factory, "orders") == 0


async def test_parallel_with_cart_api_no_deadlock(api, session_factory, catalog):
    """20 rounds of: checkout of A while A edits the cart, and checkouts of B and C whose carts
    hold the same two variants in opposite order. No deadlock, no 500."""
    v1, v2 = [await catalog.variant(stock=1000) for _ in range(2)]
    for _ in range(20):
        a, b, c = [await make_user(session_factory) for _ in range(3)]
        await put_line(session_factory, a, v1, 1)
        item = await put_line(session_factory, a, v2, 1)
        await put_line(session_factory, b, v1, 1)
        await put_line(session_factory, b, v2, 1)
        await put_line(session_factory, c, v2, 1)
        await put_line(session_factory, c, v1, 1)

        results = await _gather(
            _checkout(api, a),
            api.patch(f"/api/cart/items/{item}", json={"quantity": 2}, headers=auth(a)),
            _checkout(api, b),
            _checkout(api, c),
        )

        assert [_outcome(r) for r in results] == [
            (201, None),
            (200, None),
            (201, None),
            (201, None),
        ]
    assert await count(session_factory, "orders") == 60
    sold = await count(session_factory, "order_items")
    assert sold == 120
    async with session_factory() as s:
        quantities = await s.scalar(text("SELECT sum(quantity) FROM order_items"))
    assert await catalog.stock(v1) + await catalog.stock(v2) == 2000 - quantities
