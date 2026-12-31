"""Variants about to run out in `GET /api/admin/stats`."""


async def test_threshold_order_and_shape(catalog, stats):
    product = await catalog.product()
    await catalog.variant(product_id=product, stock=5, attributes={"color": "Đen", "size": "M"})
    await catalog.variant(product_id=product, stock=6)
    await catalog.variant(product_id=product, stock=0, attributes={})
    await catalog.variant(product_id=product, stock=5, attributes={"size": "L"})

    assert (await stats())["low_stock_variants"] == [
        {"sku": "TEST-SKU-4", "product_name": "Product 1", "variant_label": "", "stock": 0},
        {"sku": "TEST-SKU-2", "product_name": "Product 1", "variant_label": "M / Đen", "stock": 5},
        {"sku": "TEST-SKU-5", "product_name": "Product 1", "variant_label": "L", "stock": 5},
    ]


async def test_hidden_products_are_left_out(catalog, stats):
    await catalog.variant(stock=0, is_active=False)

    assert (await stats())["low_stock_variants"] == []


async def test_does_not_depend_on_the_range(catalog, stats):
    await catalog.variant(stock=0)

    body = await stats(**{"from": "2020-01-01", "to": "2020-01-01"})

    assert len(body["low_stock_variants"]) == 1


async def test_query_count_does_not_grow(catalog, order, stats, queries):  # noqa: F811
    async def count_queries() -> int:
        before = queries.count
        await stats()
        return queries.count - before

    empty = await count_queries()
    for _ in range(3):
        await order(items=[(await catalog.variant(stock=1), 1)])

    assert await count_queries() == empty
