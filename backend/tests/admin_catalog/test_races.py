"""Concurrent admin writes. Every request has its own DB connection, so they truly run in
parallel. Lock order: product, then variants by ascending id."""

import asyncio

from sqlalchemy import text

from tests.orders.conftest import count, fetch_all, insert_order, put_line
from tests.orders.test_concurrency import TIMEOUT, _checkout, _gather, _outcome, _wait_until_blocked

from .conftest import SHOP_URL, make_user
from .helpers import error

PRODUCTS = "/api/admin/products"
VARIANTS = "/api/admin/variants"


async def test_two_creates_with_one_slug(api, admin, session_factory, new_product):
    for n in range(5):
        body = new_product | {"slug": f"slug-{n}"}

        results = await _gather(*(api.post(PRODUCTS, json=body, headers=admin) for _ in range(2)))

        assert sorted(map(_outcome, results), key=str) == [
            (201, None),
            (409, "product_slug_taken"),
        ]
    assert await count(session_factory, "products") == 5


async def _while_held(session_factory, statements: list[tuple[str, dict]], request):
    """Runs `request` against an open transaction that ran `statements`: checks that it waits,
    commits the transaction, then returns the response."""
    async with session_factory() as holder:
        for sql, params in statements:
            await holder.execute(text(sql), params)
        task = asyncio.create_task(request)
        try:
            await _wait_until_blocked(session_factory)
            assert not task.done()
            await holder.commit()
        except BaseException:
            task.cancel()
            raise
    return await asyncio.wait_for(task, TIMEOUT)


LOCK_VARIANT = "SELECT id FROM product_variants WHERE id = :v FOR UPDATE"


async def test_delete_waits_for_checkout(api, admin, session_factory, catalog):
    """An order being placed while the admin deletes is seen, not left without its variant."""
    p = await catalog.product()
    v = await catalog.variant(product_id=p)
    order = await insert_order(session_factory, await make_user(session_factory))
    insert_item = (
        "INSERT INTO order_items (order_id, variant_id, sku, product_name, variant_label, "
        "unit_price, quantity) VALUES (:o, :v, 'S', 'P', '', 1, 1)"
    )

    r = await _while_held(
        session_factory,
        [(LOCK_VARIANT, {"v": v}), (insert_item, {"o": order, "v": v})],
        api.delete(f"{PRODUCTS}/{p}", headers=admin),
    )

    assert error(r) == (409, "product_in_use")
    assert await count(session_factory, "product_variants") == 1


async def test_delete_waits_for_add_to_cart(api, admin, session_factory, catalog):
    p = await catalog.product()
    v = await catalog.variant(product_id=p)
    user = await make_user(session_factory)

    r = await _while_held(
        session_factory,
        [
            ("INSERT INTO carts (user_id) VALUES (:u)", {"u": user}),
            (
                "INSERT INTO cart_items (cart_id, variant_id, quantity) "
                "SELECT id, :v, 1 FROM carts",
                {"v": v},
            ),
        ],
        api.delete(f"{PRODUCTS}/{p}", headers=admin),
    )

    assert error(r) == (409, "product_in_use")
    assert await count(session_factory, "cart_items") == 1


async def test_parallel_price_edits_keep_min_price(api, admin, session_factory, catalog):
    for _ in range(5):
        p = await catalog.product()
        a = await catalog.variant(product_id=p, price=100)
        b = await catalog.variant(product_id=p, price=200)

        results = await _gather(
            api.patch(f"{VARIANTS}/{a}", json={"price": 500}, headers=admin),
            api.patch(f"{VARIANTS}/{b}", json={"price": 400}, headers=admin),
        )

        assert [_outcome(r) for r in results] == [(200, None)] * 2
        sql = "SELECT min_price FROM products WHERE id = :p"
        assert await fetch_all(session_factory, sql, p=p) == [(400,)]


NEW_STOCK = {"stock": 15, "expected_stock": 10}


async def test_stock_edit_waits_for_checkout(api, admin, session_factory, catalog):
    v = await catalog.variant(stock=10)

    r = await _while_held(
        session_factory,
        [("UPDATE product_variants SET stock = stock - 2 WHERE id = :v", {"v": v})],
        api.patch(f"{VARIANTS}/{v}", json=NEW_STOCK, headers=admin),
    )

    assert error(r) == (409, "stock_changed")
    assert await catalog.stock(v) == 8


async def test_checkout_and_stock_edit_together(api, admin, session_factory, catalog):
    for _ in range(5):
        v = await catalog.variant(stock=10)
        user = await make_user(session_factory)
        await put_line(session_factory, user, v, 2)

        results = await _gather(
            _checkout(api, user),
            api.patch(f"{VARIANTS}/{v}", json=NEW_STOCK, headers=admin),
        )

        order, edit = map(_outcome, results)
        assert order == (201, None)
        assert (edit, await catalog.stock(v)) in (
            ((409, "stock_changed"), 8),  # checkout first
            ((200, None), 13),  # edit first
        )


async def test_two_deletes_leave_one_variant(api, admin, session_factory, catalog):
    for n in range(5):
        p = await catalog.product()
        variants = [await catalog.variant(product_id=p) for _ in range(2)]

        results = await _gather(*(api.delete(f"{VARIANTS}/{v}", headers=admin) for v in variants))

        assert sorted(map(_outcome, results), key=str) == [
            (204, None),
            (409, "last_active_variant"),
        ]
        assert await count(session_factory, "product_variants") == n + 1


async def test_images_wait_for_variant_delete(api, admin, cloudinary, session_factory, catalog):
    """A variant being deleted is not attached to an image: 422 once the delete commits, not 500."""
    p = await catalog.product()
    v = await catalog.variant(product_id=p)
    body = {"images": [{"url": SHOP_URL.format("a"), "variant_id": v}]}

    r = await _while_held(
        session_factory,
        [
            ("SELECT id FROM products WHERE id = :p FOR UPDATE", {"p": p}),
            ("DELETE FROM product_variants WHERE id = :v", {"v": v}),
        ],
        api.put(f"{PRODUCTS}/{p}/images", json=body, headers=admin),
    )

    assert error(r) == (422, "variant_not_in_product")
    assert await count(session_factory, "product_images") == 0


async def test_two_image_saves_do_not_mix(api, admin, cloudinary, session_factory, catalog):
    p = await catalog.product()
    for n in range(5):
        lists = [
            [SHOP_URL.format(f"a{n}-1"), SHOP_URL.format(f"a{n}-2")],
            [SHOP_URL.format(f"b{n}")],
        ]
        requests = [
            api.put(
                f"{PRODUCTS}/{p}/images",
                json={"images": [{"url": u} for u in urls]},
                headers=admin,
            )
            for urls in lists
        ]

        results = await _gather(*requests)

        assert [_outcome(r) for r in results] == [(200, None), (200, None)]
        saved = await fetch_all(
            session_factory, "SELECT url FROM product_images ORDER BY sort_order, id"
        )
        assert [url for (url,) in saved] in lists
