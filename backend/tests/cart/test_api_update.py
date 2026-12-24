import pytest

from .conftest import auth, cart_rows, make_user, put_line


async def patch(api, user_id, item_id, quantity):
    return await api.patch(
        f"/api/cart/items/{item_id}", json={"quantity": quantity}, headers=auth(user_id)
    )


async def test_patch_sets_quantity_and_is_repeatable(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    item = await put_line(session_factory, user_id, v, 5)

    first = await patch(api, user_id, item, 2)
    second = await patch(api, user_id, item, 2)

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert second.json()["items"][0]["quantity"] == 2
    assert await cart_rows(session_factory) == [(user_id, v, 2)]


async def test_patch_increase_over_stock_409(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=3)
    item = await put_line(session_factory, user_id, v, 1)

    r = await patch(api, user_id, item, 4)

    assert r.status_code == 409
    assert r.json() == {"code": "insufficient_stock", "message": "Chỉ còn 3 sản phẩm trong kho."}
    assert await cart_rows(session_factory) == [(user_id, v, 1)]


async def test_patch_decrease_allowed_above_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=2)
    item = await put_line(session_factory, user_id, v, 5)

    r = await patch(api, user_id, item, 4)

    assert r.status_code == 200
    assert r.json()["items"][0]["quantity"] == 4
    assert r.json()["items"][0]["status"] == "insufficient_stock"


async def test_patch_hidden_product(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    item = await put_line(session_factory, user_id, v, 3)
    await catalog.hide_product_of(v)

    up = await patch(api, user_id, item, 4)
    assert up.status_code == 409
    assert up.json() == {"code": "product_unavailable", "message": "Sản phẩm đã ngừng bán."}

    down = await patch(api, user_id, item, 1)
    assert down.status_code == 200
    assert down.json()["items"][0]["quantity"] == 1
    assert down.json()["items"][0]["status"] == "unavailable"


async def test_patch_does_not_change_stock(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    item = await put_line(session_factory, user_id, v, 1)
    await patch(api, user_id, item, 7)
    assert await catalog.stock(v) == 10


async def test_patch_other_users_item_404(api, session_factory, catalog):
    owner = await make_user(session_factory)
    other = await make_user(session_factory)
    v = await catalog.variant(stock=10)
    item = await put_line(session_factory, owner, v, 2)

    r = await patch(api, other, item, 3)

    assert r.status_code == 404
    assert r.json() == {
        "code": "cart_item_not_found",
        "message": "Không tìm thấy sản phẩm trong giỏ.",
    }
    assert await cart_rows(session_factory) == [(owner, v, 2)]
    assert (await api.get("/api/cart", headers=auth(other))).json()["items"] == []


async def test_patch_missing_item_404(api, session_factory):
    user_id = await make_user(session_factory)
    r = await patch(api, user_id, 12345, 1)
    assert r.status_code == 404
    assert r.json()["code"] == "cart_item_not_found"
    assert await cart_rows(session_factory) == []


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_patch_requires_login(api, session_factory, catalog, headers):
    user_id = await make_user(session_factory)
    v = await catalog.variant()
    item = await put_line(session_factory, user_id, v, 2)
    r = await api.patch(f"/api/cart/items/{item}", json={"quantity": 1}, headers=headers)
    assert r.status_code == 401
    assert await cart_rows(session_factory) == [(user_id, v, 2)]
