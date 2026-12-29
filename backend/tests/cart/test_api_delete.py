import pytest

from .conftest import auth, cart_rows, make_user, put_line


async def delete(api, user_id, item_id):
    return await api.delete(f"/api/cart/items/{item_id}", headers=auth(user_id))


async def test_delete_returns_remaining_cart(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    keep = await catalog.variant(price=100)
    gone = await catalog.variant(price=1_000)
    await put_line(session_factory, user_id, keep, 1)
    item = await put_line(session_factory, user_id, gone, 1)

    r = await delete(api, user_id, item)

    assert r.status_code == 200
    assert [i["variant_id"] for i in r.json()["items"]] == [keep]
    assert r.json()["subtotal"] == 100
    assert await cart_rows(session_factory) == [(user_id, keep, 1)]


async def test_delete_twice_404(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    item = await put_line(session_factory, user_id, await catalog.variant(), 1)
    assert (await delete(api, user_id, item)).status_code == 200

    r = await delete(api, user_id, item)

    assert r.status_code == 404
    assert r.json() == {
        "code": "cart_item_not_found",
        "message": "Không tìm thấy sản phẩm trong giỏ.",
    }


async def test_delete_other_users_item_404(api, session_factory, catalog):
    owner = await make_user(session_factory)
    other = await make_user(session_factory)
    v = await catalog.variant()
    item = await put_line(session_factory, owner, v, 2)

    r = await delete(api, other, item)

    assert r.status_code == 404
    assert r.json()["code"] == "cart_item_not_found"
    assert await cart_rows(session_factory) == [(owner, v, 2)]


async def test_delete_hidden_product_item(api, session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant(stock=0)
    item = await put_line(session_factory, user_id, v, 1)
    await catalog.hide_product_of(v)

    r = await delete(api, user_id, item)

    assert r.status_code == 200
    assert r.json()["items"] == []


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing", "invalid"]
)
async def test_delete_requires_login(api, session_factory, catalog, headers):
    user_id = await make_user(session_factory)
    v = await catalog.variant()
    item = await put_line(session_factory, user_id, v, 2)
    r = await api.delete(f"/api/cart/items/{item}", headers=headers)
    assert r.status_code == 401
    assert await cart_rows(session_factory) == [(user_id, v, 2)]
