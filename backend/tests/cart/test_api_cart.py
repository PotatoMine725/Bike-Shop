import pytest
from sqlalchemy import text

from .conftest import auth, cart_rows, make_user, put_line

EMPTY = {"items": [], "total_quantity": 0, "subtotal": 0}


async def test_get_empty_cart_creates_no_row(api, session_factory):
    user_id = await make_user(session_factory)
    r = await api.get("/api/cart", headers=auth(user_id))
    assert r.status_code == 200
    assert r.json() == EMPTY
    assert await cart_rows(session_factory) == []


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_get_requires_login(api, session_factory, headers):
    r = await api.get("/api/cart", headers=headers)
    assert r.status_code == 401
    assert await cart_rows(session_factory) == []


async def test_item_shape_and_totals(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    product_id = await catalog.product()
    v = await catalog.variant(
        product_id=product_id,
        price=38_500_000,
        compare_at_price=40_000_000,
        stock=3,
        attributes={"size": "S", "frame_size": 52},
    )
    await catalog.image(product_id, "/img/p.jpg")
    item_id = await put_line(session_factory, user_id, v, 2)

    r = await api.get("/api/cart", headers=auth(user_id))

    assert r.status_code == 200
    assert r.json() == {
        "items": [
            {
                "id": item_id,
                "variant_id": v,
                "sku": await _sku_of(session_factory, v),
                "attributes": {"size": "S", "frame_size": "52"},
                "product_id": product_id,
                "product_slug": "test-product-1",
                "product_name": "Product 1",
                "image_url": "/img/p.jpg",
                "unit_price": 38_500_000,
                "compare_at_price": 40_000_000,
                "quantity": 2,
                "stock": 3,
                "line_total": 77_000_000,
                "status": "ok",
            }
        ],
        "total_quantity": 2,
        "subtotal": 77_000_000,
    }


async def test_items_ordered_by_insertion(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v1, v2, v3 = [await catalog.variant() for _ in range(3)]
    ids = [await put_line(session_factory, user_id, v, 1) for v in (v3, v1, v2)]
    r = await api.get("/api/cart", headers=auth(user_id))
    assert [i["id"] for i in r.json()["items"]] == ids


async def test_price_change_is_reflected(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(price=100_000)
    await put_line(session_factory, user_id, v, 3)
    await catalog.set_variant(v, price=250_000)

    body = (await api.get("/api/cart", headers=auth(user_id))).json()

    assert body["items"][0]["unit_price"] == 250_000
    assert body["items"][0]["line_total"] == 750_000
    assert body["subtotal"] == 750_000


async def test_status_of_each_line(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    ok = await catalog.variant(price=100, stock=5)
    short = await catalog.variant(price=1_000, stock=1)
    empty = await catalog.variant(price=10_000, stock=0)
    hidden = await catalog.variant(price=100_000, stock=5, is_active=False)
    for v in (ok, short, empty, hidden):
        await put_line(session_factory, user_id, v, 2)

    body = (await api.get("/api/cart", headers=auth(user_id))).json()

    assert [i["status"] for i in body["items"]] == [
        "ok",
        "insufficient_stock",
        "out_of_stock",
        "unavailable",
    ]
    assert body["subtotal"] == 200  # only the `ok` line
    assert body["total_quantity"] == 8
    assert [i["line_total"] for i in body["items"]] == [200, 2_000, 20_000, 200_000]


async def test_status_unavailable_wins_over_out_of_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=0, is_active=False)
    await put_line(session_factory, user_id, v, 1)
    body = (await api.get("/api/cart", headers=auth(user_id))).json()
    assert body["items"][0]["status"] == "unavailable"


async def test_image_prefers_variant_then_product_then_null(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    p1 = await catalog.product()
    with_own = await catalog.variant(product_id=p1)
    other = await catalog.variant(product_id=p1)
    await catalog.image(p1, "/p1-second.jpg", sort_order=2)
    await catalog.image(p1, "/p1-first.jpg", sort_order=1)
    await catalog.image(p1, "/p1-own.jpg", variant_id=with_own, sort_order=5)
    p2 = await catalog.product()
    no_image = await catalog.variant(product_id=p2)
    for v in (with_own, other, no_image):
        await put_line(session_factory, user_id, v, 1)

    body = (await api.get("/api/cart", headers=auth(user_id))).json()

    assert [i["image_url"] for i in body["items"]] == ["/p1-own.jpg", "/p1-first.jpg", None]


async def test_query_count_constant(api, session_factory, catalog, queries):
    one = await make_user(session_factory)
    many = await make_user(session_factory)
    await put_line(session_factory, one, await catalog.variant(), 1)
    for _ in range(20):
        v = await catalog.variant()
        await catalog.image((await _product_of(session_factory, v)), "/x.jpg", variant_id=v)
        await put_line(session_factory, many, v, 1)

    queries.count = 0
    assert len((await api.get("/api/cart", headers=auth(one))).json()["items"]) == 1
    with_one = queries.count
    queries.count = 0
    assert len((await api.get("/api/cart", headers=auth(many))).json()["items"]) == 20
    with_twenty = queries.count

    assert with_one == with_twenty
    assert with_twenty <= 3  # 2 from auth (revoked token, user) + 1 for the cart


async def _product_of(factory, variant_id: int) -> int:
    async with factory() as s:
        return await s.scalar(
            text("SELECT product_id FROM product_variants WHERE id = :id"), {"id": variant_id}
        )


async def _sku_of(factory, variant_id: int) -> str:
    async with factory() as s:
        return await s.scalar(
            text("SELECT sku FROM product_variants WHERE id = :id"), {"id": variant_id}
        )
