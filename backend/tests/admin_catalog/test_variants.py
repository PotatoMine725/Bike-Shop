import pytest

from tests.orders.conftest import CHECKOUT_BODY, count, fetch_all

from .conftest import auth, make_user
from .helpers import error, snapshot

URL = "/api/admin/variants"
PRODUCTS = "/api/admin/products"


async def _patch(api, admin, variant_id: int, **changes):
    return await api.patch(f"{URL}/{variant_id}", json=changes, headers=admin)


async def _product(api, admin, product_id: int) -> dict:
    return (await api.get(f"{PRODUCTS}/{product_id}", headers=admin)).json()


async def _min_price(factory, product_id: int) -> int:
    sql = "SELECT min_price FROM products WHERE id = :id"
    return (await fetch_all(factory, sql, id=product_id))[0][0]


async def test_create_returns_the_variant(api, admin, session_factory, catalog):
    p = await catalog.product(is_active=False)
    body = {
        "product_id": p,
        "sku": "ROAD-001-M",
        "attributes": {"size": " M ", "color": "Đen"},
        "price": 300,
        "compare_at_price": 400,
        "stock": 5,
        "weight_g": 9000,
    }

    r = await api.post(URL, json=body, headers=admin)

    assert r.status_code == 201, r.text
    created = body | {"id": r.json()["id"], "attributes": {"size": "M", "color": "Đen"}}
    assert r.json() == created
    assert (await _product(api, admin, p))["variants"] == [created]
    assert await _min_price(session_factory, p) == 300

    cheaper = {"product_id": p, "sku": "ROAD-001-L", "price": 200}
    r = await api.post(URL, json=cheaper, headers=admin)

    assert r.json() == cheaper | {
        "id": r.json()["id"],
        "attributes": {},
        "compare_at_price": None,
        "stock": 0,
        "weight_g": None,
    }
    assert await _min_price(session_factory, p) == 200
    product = await _product(api, admin, p)
    assert (product["min_price"], product["stock"]) == (200, 5)


async def test_sku_is_upper_case_and_unique(api, admin, catalog):
    p, other = [await catalog.product() for _ in range(2)]
    first = await api.post(URL, json={"product_id": p, "sku": " abc-1 ", "price": 1}, headers=admin)
    assert (first.status_code, first.json()["sku"]) == (201, "ABC-1")

    again = await api.post(
        URL, json={"product_id": other, "sku": "ABC-1", "price": 1}, headers=admin
    )
    assert error(again) == (409, "variant_sku_taken")

    second = await catalog.variant(product_id=other)
    assert error(await _patch(api, admin, second, sku="abc-1")) == (409, "variant_sku_taken")
    assert (await _patch(api, admin, first.json()["id"], sku="abc-1")).status_code == 200


async def test_unknown_product_or_variant_is_404(api, admin):
    r = await api.post(URL, json={"product_id": 999, "sku": "A", "price": 1}, headers=admin)
    assert error(r) == (404, "product_not_found")

    for changes in ({"price": 1}, {}):
        assert error(await _patch(api, admin, 999, **changes)) == (404, "variant_not_found")


INVALID = [
    {"price": 0},
    {"price": 1_000_000_001},
    {"price": None},
    {"compare_at_price": 1_000_000_001},
    {"weight_g": -1},
    {"weight_g": 1_000_001},
    {"attributes": {str(n): "x" for n in range(6)}},
    {"attributes": {"size": "x" * 37}},
    {"attributes": {"size": 42}},
    {"attributes": {"size": ""}},
    {"attributes": {"k" * 31: "x"}},
    {"attributes": {"size": "a\x00"}},
    {"attributes": None},
    {"sku": ""},
    {"sku": "a" * 65},
    {"sku": "ß" * 33},  # "SS" in upper case: 66 characters
    {"sku": None},
    {"color": "red"},
]


@pytest.mark.parametrize("change", INVALID, ids=lambda change: ascii(change)[:30])
async def test_limits(api, admin, session_factory, catalog, change):
    v = await catalog.variant()
    before = await snapshot(session_factory)
    valid = {"product_id": 1, "sku": "NEW", "price": 100}

    created = await api.post(URL, json=valid | change, headers=admin)
    patched = await _patch(api, admin, v, **change)

    assert error(created) == (422, "validation_error")
    assert error(patched) == (422, "validation_error")
    assert await snapshot(session_factory) == before


@pytest.mark.parametrize("stock", [-1, 1_000_001, None])
async def test_stock_limits_on_create(api, admin, session_factory, catalog, stock):
    body = {"product_id": await catalog.product(), "sku": "A", "price": 1, "stock": stock}

    assert error(await api.post(URL, json=body, headers=admin)) == (422, "validation_error")
    assert await count(session_factory, "product_variants") == 0


async def test_product_cannot_change(api, admin, catalog):
    v, other = await catalog.variant(), await catalog.product()

    r = await _patch(api, admin, v, product_id=other)

    assert error(r) == (422, "validation_error")


async def test_longest_label_can_be_ordered(api, admin, session_factory, catalog):
    v = await catalog.variant()
    attributes = {str(n): str(n) * 36 for n in range(5)}
    assert (await _patch(api, admin, v, attributes=attributes)).status_code == 200
    user = auth(await make_user(session_factory))

    line = {"variant_id": v, "quantity": 1}
    assert (await api.post("/api/cart/items", json=line, headers=user)).status_code == 200
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=user)

    assert r.status_code == 201, r.text
    assert len(r.json()["items"][0]["variant_label"]) == 192


async def test_compare_at_price_uses_merged_values(api, admin, catalog):
    v = await catalog.variant(price=100, compare_at_price=200)

    too_high = await _patch(api, admin, v, price=300)
    too_low = await _patch(api, admin, v, compare_at_price=99)
    assert error(too_high) == error(too_low) == (422, "validation_error")
    assert "compare_at_price" in too_high.json()["message"]

    both = await _patch(api, admin, v, price=300, compare_at_price=300)
    assert (both.status_code, both.json()["price"]) == (200, 300)
    cleared = await _patch(api, admin, v, compare_at_price=None)
    assert (cleared.status_code, cleared.json()["compare_at_price"]) == (200, None)

    body = {"product_id": 1, "sku": "NEW", "price": 2, "compare_at_price": 1}
    assert error(await api.post(URL, json=body, headers=admin)) == (422, "validation_error")


async def test_price_change_keeps_stock_and_orders(api, admin, session_factory, catalog):
    v = await catalog.variant(price=1_000_000, stock=10)
    user = auth(await make_user(session_factory))
    line = {"variant_id": v, "quantity": 2}
    assert (await api.post("/api/cart/items", json=line, headers=user)).status_code == 200
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=user)
    assert r.status_code == 201, r.text

    r = await _patch(api, admin, v, price=2_000_000)

    assert (r.status_code, r.json()["price"], r.json()["stock"]) == (200, 2_000_000, 8)
    order = (await api.get(f"/api/orders/{(await _code(session_factory))}", headers=user)).json()
    assert order["items"][0]["unit_price"] == 1_000_000


async def _code(factory) -> str:
    return (await fetch_all(factory, "SELECT code FROM orders"))[0][0]


async def test_attributes_are_replaced_when_sent(api, admin, catalog):
    v = await catalog.variant(attributes={"size": "M", "color": "Đen"})

    kept = await _patch(api, admin, v, weight_g=1)
    replaced = await _patch(api, admin, v, attributes={"size": "L"})

    assert kept.json()["attributes"] == {"size": "M", "color": "Đen"}
    assert replaced.json()["attributes"] == {"size": "L"}
    assert replaced.json()["weight_g"] == 1


async def test_updated_at_moves_only_with_min_price(api, admin, catalog):
    """The chatbot treats a product with a new `updated_at` as not indexed yet."""
    p = await catalog.product()
    low = {"product_id": p, "sku": "LOW", "price": 100}
    high = {"product_id": p, "sku": "HIGH", "price": 200}
    low, high = [(await api.post(URL, json=b, headers=admin)).json()["id"] for b in (low, high)]
    before = (await _product(api, admin, p))["updated_at"]

    for variant, changes in ((low, {"weight_g": 5}), (high, {"price": 300}), (low, {"price": 100})):
        assert (await _patch(api, admin, variant, **changes)).status_code == 200
    assert (await _product(api, admin, p))["updated_at"] == before

    assert (await _patch(api, admin, low, price=400)).status_code == 200
    product = await _product(api, admin, p)
    assert product["min_price"] == 300
    assert product["updated_at"] > before
