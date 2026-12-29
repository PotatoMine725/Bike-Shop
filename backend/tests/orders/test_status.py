"""Every status change goes through `change_status`, which writes the history. `cancel_order`
returns stock exactly once. Both run in the caller's transaction (the caller commits)."""

from sqlalchemy import text

from app.modules.orders.service import OrderService

from .conftest import fetch_all, insert_order, make_user


async def _history(factory, order_id):
    return await fetch_all(
        factory,
        "SELECT from_status, to_status, changed_by FROM order_status_history "
        "WHERE order_id = :o ORDER BY id",
        o=order_id,
    )


async def _status(factory, order_id):
    rows = await fetch_all(
        factory,
        "SELECT o.status, p.status FROM orders o JOIN payments p ON p.order_id = o.id "
        "WHERE o.id = :o",
        o=order_id,
    )
    return rows[0]


async def test_change_status_writes_history(session_factory):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id, status="paid")
    async with session_factory() as s:
        before = await s.scalar(
            text("SELECT updated_at FROM orders WHERE id = :o"), {"o": order_id}
        )
        assert await OrderService(s).change_status(
            order_id, ["paid", "processing"], "refunding", changed_by=user_id
        )
        await s.commit()

    assert (await _status(session_factory, order_id))[0] == "refunding"
    assert await _history(session_factory, order_id) == [("paid", "refunding", user_id)]
    after = await fetch_all(
        session_factory, "SELECT updated_at FROM orders WHERE id = :o", o=order_id
    )
    assert after[0][0] > before


async def test_change_status_from_wrong_status_returns_false(session_factory):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id, status="delivered")
    async with session_factory() as s:
        assert not await OrderService(s).change_status(order_id, ["paid"], "processing", None)
        await s.commit()

    assert (await _status(session_factory, order_id))[0] == "delivered"
    assert await _history(session_factory, order_id) == []


async def test_change_status_of_missing_order_returns_false(session_factory):
    async with session_factory() as s:
        assert not await OrderService(s).change_status(999, ["paid"], "processing", None)


async def test_cancel_returns_stock_once(session_factory, catalog):
    user_id = await make_user(session_factory)
    v1 = await catalog.variant(stock=3)
    v2 = await catalog.variant(stock=0)
    order_id = await insert_order(session_factory, user_id, items=[(v2, 2), (v1, 1)])

    for expected in (True, False):
        async with session_factory() as s:
            assert await OrderService(s).cancel_order(order_id, changed_by=user_id) is expected
            await s.commit()

    assert await catalog.stock(v1) == 4
    assert await catalog.stock(v2) == 2
    assert await _status(session_factory, order_id) == ("cancelled", "cancelled")
    assert await _history(session_factory, order_id) == [("pending_payment", "cancelled", user_id)]


async def test_cancel_by_system_has_no_author(session_factory):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id)
    async with session_factory() as s:
        assert await OrderService(s).cancel_order(order_id, changed_by=None)
        await s.commit()
    assert await _history(session_factory, order_id) == [("pending_payment", "cancelled", None)]


async def test_cancel_skips_deleted_variant(session_factory, catalog):
    user_id = await make_user(session_factory)
    v1 = await catalog.variant(stock=1)
    v2 = await catalog.variant(stock=1)
    order_id = await insert_order(session_factory, user_id, items=[(v1, 1), (v2, 1)])
    async with session_factory() as s:
        await s.execute(text("DELETE FROM product_variants WHERE id = :v"), {"v": v2})
        await s.commit()

    async with session_factory() as s:
        assert await OrderService(s).cancel_order(order_id, changed_by=None)
        await s.commit()

    assert await catalog.stock(v1) == 2
    assert (await _status(session_factory, order_id))[0] == "cancelled"


async def test_cancel_non_pending_does_nothing(session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=1)
    order_id = await insert_order(session_factory, user_id, status="paid", items=[(v, 1)])
    async with session_factory() as s:
        assert not await OrderService(s).cancel_order(order_id, changed_by=None)
        await s.commit()

    assert await catalog.stock(v) == 1
    assert await _status(session_factory, order_id) == ("paid", "pending")
    assert await _history(session_factory, order_id) == []
