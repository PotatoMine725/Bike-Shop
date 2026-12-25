import pytest
from sqlalchemy import text

from tests.orders.conftest import CHECKOUT_BODY, fetch_all

from .conftest import add_category, auth, make_user
from .helpers import error, snapshot

URL = "/api/admin/products"


@pytest.fixture
async def product(api, admin, new_product) -> dict:
    body = new_product | {"description": "Mô tả", "specs": {"Khung": "Carbon", "Số": 11}}
    r = await api.post(URL, json=body, headers=admin)
    assert r.status_code == 201, r.text
    return r.json()


async def _patch(api, admin, product_id: int, **changes):
    return await api.patch(f"{URL}/{product_id}", json=changes, headers=admin)


async def test_rename_keeps_everything_else(api, admin, product):
    r = await _patch(api, admin, product["id"], name=" Tên mới ")

    assert r.status_code == 200, r.text
    changed = {"name": "Tên mới", "updated_at": r.json()["updated_at"]}
    assert r.json() == product | changed
    assert r.json()["updated_at"] > product["updated_at"]
    assert (await api.get(f"{URL}/{product['id']}", headers=admin)).json() == r.json()


async def test_every_field_can_change(api, admin, session_factory, product):
    category = await add_category(session_factory, "phu-kien")
    changes = {
        "slug": "den-xe",
        "type": "accessory",
        "category_id": category,
        "description": "",
        "specs": {"Pin": "AAA"},
    }

    r = await _patch(api, admin, product["id"], **changes)

    assert r.status_code == 200, r.text
    assert {k: r.json()[k] for k in changes} == changes
    assert r.json()["category_name"] == "Category phu-kien"


async def test_specs_are_replaced_when_sent(api, admin, product):
    assert (await _patch(api, admin, product["id"], specs={})).json()["specs"] == {}


@pytest.mark.parametrize(
    "field",
    ["name", "slug", "type", "category_id", "brand_id", "description", "specs", "is_active"],
)
async def test_null_is_422(api, admin, session_factory, product, field):
    before = await snapshot(session_factory)

    r = await _patch(api, admin, product["id"], **{field: None})

    assert error(r) == (422, "validation_error")
    assert await snapshot(session_factory) == before


@pytest.mark.parametrize("field", ["min_price", "stock", "color"])
async def test_unknown_field_is_422(api, admin, product, field):
    assert error(await _patch(api, admin, product["id"], **{field: 1})) == (422, "validation_error")


async def test_empty_patch_changes_nothing(api, admin, product):
    r = await _patch(api, admin, product["id"])

    assert (r.status_code, r.json()) == (200, product)


async def test_slug_conflicts(api, admin, new_product, product):
    other = await api.post(URL, json=new_product | {"slug": "other"}, headers=admin)
    assert other.status_code == 201

    same = await _patch(api, admin, product["id"], slug=product["slug"])
    taken = await _patch(api, admin, product["id"], slug="other")

    assert same.status_code == 200
    assert error(taken) == (409, "product_slug_taken")


async def test_references_are_checked(api, admin, product):
    for change, code in (
        ({"category_id": 999}, "category_not_found"),
        ({"brand_id": 999}, "brand_not_found"),
        ({"type": "part"}, "category_type_mismatch"),  # against the category it already has
    ):
        assert error(await _patch(api, admin, product["id"], **change)) == (422, code)


async def test_mismatched_product_can_still_be_renamed(api, admin, session_factory, product):
    async with session_factory() as s:
        await s.execute(text("UPDATE products SET type = 'part'"))
        await s.commit()

    assert (await _patch(api, admin, product["id"], name="Tên mới")).status_code == 200


async def test_activate_needs_a_variant(api, admin, catalog, product):
    r = await _patch(api, admin, product["id"], is_active=True)
    assert error(r) == (409, "product_has_no_variants")

    await catalog.variant(product_id=product["id"], price=500)
    r = await _patch(api, admin, product["id"], is_active=True)

    assert (r.status_code, r.json()["is_active"]) == (200, True)
    public = (await api.get("/api/products")).json()["items"]
    assert [p["slug"] for p in public] == [product["slug"]]


async def test_hide_keeps_carts_and_orders(api, admin, session_factory, catalog):
    buyer, other = [auth(await make_user(session_factory)) for _ in range(2)]
    variant = await catalog.variant(stock=10)
    line = {"variant_id": variant, "quantity": 2}
    for user in (buyer, other):
        assert (await api.post("/api/cart/items", json=line, headers=user)).status_code == 200
    order = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=buyer)
    assert order.status_code == 201, order.text
    orders = "SELECT to_jsonb(o), to_jsonb(i) FROM orders o JOIN order_items i ON i.order_id = o.id"
    before = await fetch_all(session_factory, orders)
    product_id = (await fetch_all(session_factory, "SELECT id FROM products"))[0][0]

    assert (await _patch(api, admin, product_id, is_active=False)).status_code == 200

    cart = (await api.get("/api/cart", headers=other)).json()
    assert [i["status"] for i in cart["items"]] == ["unavailable"]
    r = await api.post("/api/orders/checkout", json=CHECKOUT_BODY, headers=other)
    assert error(r) == (409, "product_unavailable")
    assert await fetch_all(session_factory, orders) == before
    assert await catalog.stock(variant) == 8


async def test_unknown_id_is_404(api, admin):
    assert error(await _patch(api, admin, 999, name="A")) == (404, "product_not_found")
    assert error(await _patch(api, admin, 999)) == (404, "product_not_found")
