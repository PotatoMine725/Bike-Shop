import pytest

from app.modules.orders.models import ORDER_STATUSES
from tests.orders.conftest import cart_rows, count, fetch_all, insert_order, put_line

from .conftest import make_user
from .helpers import error, snapshot

URL = "/api/admin/products"


@pytest.mark.parametrize("is_active", [True, False])
async def test_unused_product_is_deleted(
    api, admin, session_factory, catalog, reindexed, is_active
):
    p = await catalog.product(is_active=is_active)
    v = await catalog.variant(product_id=p)
    await catalog.image(p, "/a.jpg", variant_id=v)
    kept = await catalog.variant()

    r = await api.delete(f"{URL}/{p}", headers=admin)

    assert (r.status_code, r.content) == (204, b"")
    assert await fetch_all(session_factory, "SELECT id FROM product_variants") == [(kept,)]
    assert await count(session_factory, "products") == 1
    assert await count(session_factory, "product_images") == 0
    assert reindexed == [("product", str(p))]
    assert error(await api.delete(f"{URL}/{p}", headers=admin)) == (404, "product_not_found")


async def test_product_without_variants_is_deleted(api, admin, session_factory, catalog):
    p = await catalog.product()

    assert (await api.delete(f"{URL}/{p}", headers=admin)).status_code == 204
    assert await count(session_factory, "products") == 0


async def test_in_a_cart_is_409(api, admin, session_factory, catalog, reindexed):
    p = await catalog.product()
    v1, v2 = [await catalog.variant(product_id=p) for _ in range(2)]
    first, second = [await make_user(session_factory) for _ in range(2)]
    await put_line(session_factory, first, v1, 1)
    await put_line(session_factory, first, v2, 1)
    await put_line(session_factory, second, v2, 1)
    before = await snapshot(session_factory), await cart_rows(session_factory)

    r = await api.delete(f"{URL}/{p}", headers=admin)

    assert error(r) == (409, "product_in_use")
    assert r.json()["message"] == (
        "Sản phẩm đang có trong 2 giỏ hàng nên không xoá được. Hãy chuyển sang ngừng bán."
    )
    assert (await snapshot(session_factory), await cart_rows(session_factory)) == before
    assert reindexed == []


@pytest.mark.parametrize("status", ORDER_STATUSES)
async def test_in_an_order_is_409(api, admin, session_factory, catalog, status):
    v = await catalog.variant(product_id=await catalog.product())
    user = await make_user(session_factory)
    await insert_order(session_factory, user, status=status, items=[(v, 1)])

    r = await api.delete(f"{URL}/1", headers=admin)

    assert error(r) == (409, "product_in_use")
    assert "trong 1 đơn hàng nên" in r.json()["message"]
    assert await fetch_all(session_factory, "SELECT variant_id FROM order_items") == [(v,)]


async def test_two_lines_of_one_order_count_once(api, admin, session_factory, catalog):
    p = await catalog.product()
    v1, v2 = [await catalog.variant(product_id=p) for _ in range(2)]
    user = await make_user(session_factory)
    await insert_order(session_factory, user, items=[(v1, 1), (v2, 1)])
    await put_line(session_factory, user, v1, 1)

    r = await api.delete(f"{URL}/{p}", headers=admin)

    assert "trong 1 giỏ hàng và 1 đơn hàng nên" in r.json()["message"]


async def test_bad_id_is_422(api, admin):
    assert error(await api.delete(f"{URL}/0", headers=admin)) == (422, "validation_error")
