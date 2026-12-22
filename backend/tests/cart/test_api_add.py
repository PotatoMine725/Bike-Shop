import pytest

from .conftest import auth, cart_rows, make_user, put_line


async def add(api, user_id, variant_id, quantity=1, **extra):
    return await api.post(
        "/api/cart/items",
        json={"variant_id": variant_id, "quantity": quantity, **extra},
        headers=auth(user_id),
    )


async def test_add_new_variant(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(price=500_000, stock=10)

    r = await add(api, user_id, v, 2)

    assert r.status_code == 200
    body = r.json()
    assert [(i["variant_id"], i["quantity"]) for i in body["items"]] == [(v, 2)]
    assert body["subtotal"] == 1_000_000
    assert await cart_rows(session_factory) == [(user_id, v, 2)]


async def test_add_same_variant_sums(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    await add(api, user_id, v, 2)

    r = await add(api, user_id, v, 3)

    assert r.status_code == 200
    assert [(i["variant_id"], i["quantity"]) for i in r.json()["items"]] == [(v, 5)]
    assert await cart_rows(session_factory) == [(user_id, v, 5)]


@pytest.mark.parametrize("case", ["missing", "hidden"])
async def test_add_missing_or_hidden_variant_404_leaves_no_cart(
    api, session_factory, catalog, case
):
    user_id = await make_user(session_factory)
    v = 999_999 if case == "missing" else await catalog.variant(is_active=False)

    r = await add(api, user_id, v)

    assert r.status_code == 404
    assert r.json() == {"code": "variant_not_found", "message": "Không tìm thấy sản phẩm."}
    assert await cart_rows(session_factory) == []


async def test_add_to_existing_cart_keeps_other_lines(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    old = await catalog.variant()
    new = await catalog.variant()
    await put_line(session_factory, user_id, old, 1)

    r = await add(api, user_id, new, 1)

    assert [i["variant_id"] for i in r.json()["items"]] == [old, new]


async def test_client_price_is_ignored(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(price=900_000)

    r = await add(api, user_id, v, 1, price=1, unit_price=1)

    assert r.status_code == 200
    assert r.json()["items"][0]["unit_price"] == 900_000
    assert r.json()["subtotal"] == 900_000


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_add_requires_login(api, session_factory, catalog, headers):
    v = await catalog.variant()
    r = await api.post("/api/cart/items", json={"variant_id": v, "quantity": 1}, headers=headers)
    assert r.status_code == 401
    assert await cart_rows(session_factory) == []


async def test_add_over_stock_409_keeps_cart(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await add(api, user_id, v, 2)

    r = await add(api, user_id, v, 2)

    assert r.status_code == 409
    assert r.json() == {"code": "insufficient_stock", "message": "Chỉ còn 3 sản phẩm trong kho."}
    assert await cart_rows(session_factory) == [(user_id, v, 2)]


async def test_add_up_to_exact_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await add(api, user_id, v, 2)

    r = await add(api, user_id, v, 1)

    assert r.status_code == 200
    assert await cart_rows(session_factory) == [(user_id, v, 3)]


async def test_add_when_out_of_stock_409(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=0)

    r = await add(api, user_id, v, 1)

    assert r.status_code == 409
    assert r.json() == {"code": "insufficient_stock", "message": "Sản phẩm đã hết hàng."}
    assert await cart_rows(session_factory) == []


async def test_add_over_99_409(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=200)
    await add(api, user_id, v, 60)

    r = await add(api, user_id, v, 40)

    assert r.status_code == 409
    assert r.json() == {
        "code": "quantity_limit_exceeded",
        "message": "Mỗi sản phẩm chỉ được mua tối đa 99.",
    }
    assert await cart_rows(session_factory) == [(user_id, v, 60)]


async def test_stock_error_wins_over_limit(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=80)
    await add(api, user_id, v, 60)

    r = await add(api, user_id, v, 40)

    assert r.status_code == 409
    assert r.json()["code"] == "insufficient_stock"


async def test_add_does_not_change_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    await add(api, user_id, v, 3)
    await add(api, user_id, v, 1)  # rejected
    assert await catalog.stock(v) == 3
