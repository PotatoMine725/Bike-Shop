"""Writes of one user are serialized by locking the cart row. Requests run truly in parallel:
every request has its own DB connection (NullPool)."""

import asyncio

import httpx
from sqlalchemy import text

from .conftest import auth, cart_rows, make_user, put_line

TIMEOUT = 20


async def _add(api, user_id, variant_id, quantity=1):
    return await api.post(
        "/api/cart/items",
        json={"variant_id": variant_id, "quantity": quantity},
        headers=auth(user_id),
    )


def _statuses(results) -> list:
    return sorted(
        (r.status_code if isinstance(r, httpx.Response) else repr(r) for r in results), key=str
    )


async def test_ten_parallel_adds_sum_to_ten(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=100)

    results = await asyncio.wait_for(
        asyncio.gather(*(_add(api, user_id, v) for _ in range(10)), return_exceptions=True),
        TIMEOUT,
    )

    assert _statuses(results) == [200] * 10
    assert await cart_rows(session_factory) == [(user_id, v, 10)]


async def test_parallel_adds_never_exceed_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=5)

    results = await asyncio.wait_for(
        asyncio.gather(*(_add(api, user_id, v) for _ in range(10)), return_exceptions=True),
        TIMEOUT,
    )

    assert _statuses(results) == [200] * 5 + [409] * 5
    assert await cart_rows(session_factory) == [(user_id, v, 5)]


async def _wait_until_blocked(session_factory) -> None:
    """Returns once some backend of this DB waits on a row lock (fails after TIMEOUT)."""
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


async def test_write_waits_for_cart_lock(api, session_factory, catalog):
    """While another transaction holds the cart, a write waits; then it sees the new quantity."""
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=50)
    await put_line(session_factory, user_id, v, 1)

    async with session_factory() as holder:
        await holder.execute(
            text("SELECT id FROM carts WHERE user_id = :u FOR UPDATE"), {"u": user_id}
        )
        await holder.execute(text("UPDATE cart_items SET quantity = 4"))
        request = asyncio.create_task(_add(api, user_id, v, 1))
        try:
            await _wait_until_blocked(session_factory)
            assert not request.done()
            await holder.commit()
        except BaseException:
            request.cancel()
            raise

    r = await asyncio.wait_for(request, TIMEOUT)
    assert r.status_code == 200
    assert r.json()["items"][0]["quantity"] == 5
    assert await cart_rows(session_factory) == [(user_id, v, 5)]


async def test_parallel_merges_same_result(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    a, b = [await catalog.variant(stock=10) for _ in range(2)]
    body = {"items": [{"variant_id": a, "quantity": 3}, {"variant_id": b, "quantity": 2}]}

    results = await asyncio.wait_for(
        asyncio.gather(
            *(api.post("/api/cart/merge", json=body, headers=auth(user_id)) for _ in range(2)),
            return_exceptions=True,
        ),
        TIMEOUT,
    )

    assert _statuses(results) == [200, 200]
    assert results[0].json() == results[1].json()
    assert await cart_rows(session_factory) == [(user_id, a, 3), (user_id, b, 2)]
