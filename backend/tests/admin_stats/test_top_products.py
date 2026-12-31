"""Best-selling products of `GET /api/admin/stats`."""

import pytest
from sqlalchemy import text


async def test_adds_up_variants_and_orders(catalog, order, stats):
    a = await catalog.product()
    a1 = await catalog.variant(product_id=a)
    a2 = await catalog.variant(product_id=a)
    b1 = await catalog.variant()
    await order("paid", items=[(a1, 1), (b1, 3)])
    await order("delivered", items=[(a2, 4)])

    assert (await stats())["top_products"] == [
        {"product_id": 1, "product_name": "Product 1", "quantity_sold": 5},
        {"product_id": 2, "product_name": "Product 4", "quantity_sold": 3},
    ]


@pytest.mark.parametrize("status", ["pending_payment", "cancelled", "refunding", "refunded"])
async def test_ignores_orders_that_are_not_revenue(catalog, order, stats, status):
    await order(status, items=[(await catalog.variant(), 1)])

    assert (await stats())["top_products"] == []


async def test_ignores_other_days(catalog, order, stats):
    await order(at="2026-12-31T00:00:00+07:00", items=[(await catalog.variant(), 1)])

    assert (await stats())["top_products"] == []


async def test_five_at_most_ties_by_product_id(catalog, order, stats):
    variants = [await catalog.variant() for _ in range(7)]
    items = [(v, 2) for v in reversed(variants[:6])]
    await order(items=[*items, (variants[6], 3)])

    top = (await stats())["top_products"]

    assert [p["product_id"] for p in top] == [7, 1, 2, 3, 4]


async def test_hidden_and_renamed_product_stays(catalog, order, stats, session_factory):
    variant = await catalog.variant()
    await order(items=[(variant, 1)])
    await catalog.hide_product_of(variant)
    async with session_factory() as s:
        await s.execute(text("UPDATE products SET name = 'Tên mới'"))
        await s.commit()

    assert (await stats())["top_products"] == [
        {"product_id": 1, "product_name": "Tên mới", "quantity_sold": 1}
    ]


async def test_deleted_variant_keeps_revenue(order, stats):
    await order(items=[(None, 1)])

    body = await stats()

    assert body["revenue"] == 1_150_000
    assert body["top_products"] == []
