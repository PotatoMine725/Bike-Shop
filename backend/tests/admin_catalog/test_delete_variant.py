from tests.orders.conftest import cart_rows, count, fetch_all, insert_order, put_line

from .conftest import make_user
from .helpers import error, snapshot

URL = "/api/admin/variants"
PRODUCTS = "/api/admin/products"


async def _min_price(factory) -> int:
    return (await fetch_all(factory, "SELECT min_price FROM products"))[0][0]


async def test_unused_variant_is_deleted(api, admin, session_factory, catalog, reindexed):
    p = await catalog.product()
    cheap = await catalog.variant(product_id=p, price=100, stock=1)
    kept = await catalog.variant(product_id=p, price=200, stock=4)
    image = await catalog.image(p, "/a.jpg", variant_id=cheap)

    r = await api.delete(f"{URL}/{cheap}", headers=admin)

    assert (r.status_code, r.content) == (204, b"")
    product = (await api.get(f"{PRODUCTS}/{p}", headers=admin)).json()
    assert [v["id"] for v in product["variants"]] == [kept]
    assert (product["min_price"], product["stock"]) == (200, 4)
    assert await _min_price(session_factory) == 200
    assert product["images"] == [
        {"id": image, "url": "/a.jpg", "variant_id": None, "sort_order": 0}
    ]
    assert reindexed == []


async def test_in_a_cart_or_order_is_409(api, admin, session_factory, catalog):
    p = await catalog.product()
    in_cart, in_order, unused = [await catalog.variant(product_id=p) for _ in range(3)]
    user = await make_user(session_factory)
    await put_line(session_factory, user, in_cart, 1)
    await insert_order(session_factory, user, status="cancelled", items=[(in_order, 1)])
    before = await snapshot(session_factory), await cart_rows(session_factory)

    for variant, where in ((in_cart, "1 giỏ hàng"), (in_order, "1 đơn hàng")):
        r = await api.delete(f"{URL}/{variant}", headers=admin)
        assert error(r) == (409, "variant_in_use")
        assert r.json()["message"] == (
            f"Biến thể đang có trong {where} nên không xoá được. Hãy đặt tồn kho về 0."
        )

    assert (await snapshot(session_factory), await cart_rows(session_factory)) == before
    assert await fetch_all(session_factory, "SELECT variant_id FROM order_items") == [(in_order,)]
    assert (await api.delete(f"{URL}/{unused}", headers=admin)).status_code == 204


async def test_last_variant_of_an_active_product_is_409(api, admin, session_factory, catalog):
    p = await catalog.product()
    v = await catalog.variant(product_id=p)

    r = await api.delete(f"{URL}/{v}", headers=admin)

    assert error(r) == (409, "last_active_variant")
    assert await count(session_factory, "product_variants") == 1

    path = f"{PRODUCTS}/{p}"
    assert (await api.patch(path, json={"is_active": False}, headers=admin)).status_code == 200
    assert (await api.delete(f"{URL}/{v}", headers=admin)).status_code == 204
    assert await _min_price(session_factory) == 0


async def test_unknown_id_is_404(api, admin):
    assert error(await api.delete(f"{URL}/999", headers=admin)) == (404, "variant_not_found")
    assert error(await api.delete(f"{URL}/0", headers=admin)) == (422, "validation_error")
