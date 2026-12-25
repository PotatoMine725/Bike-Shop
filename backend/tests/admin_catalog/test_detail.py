import pytest

from .helpers import error

SUMMARY_KEYS = {
    "id",
    "name",
    "slug",
    "type",
    "category_id",
    "category_name",
    "brand_id",
    "brand_name",
    "min_price",
    "stock",
    "is_active",
    "created_at",
    "updated_at",
}


async def test_hidden_product_is_visible_to_admin(api, admin, catalog):
    p = await catalog.product(is_active=False)
    v1 = await catalog.variant(product_id=p, price=300, stock=1)
    v2 = await catalog.variant(product_id=p, price=200, stock=4, attributes={"size": "L"})
    second = await catalog.image(p, "/b.jpg", sort_order=1)
    first = await catalog.image(p, "/a.jpg", sort_order=0, variant_id=v2)

    r = await api.get(f"/api/admin/products/{p}", headers=admin)

    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == SUMMARY_KEYS | {"description", "specs", "variants", "images"}
    assert (body["min_price"], body["stock"], body["is_active"]) == (200, 5, False)
    assert (body["category_name"], body["brand_name"]) == ("Cat 1", "Brand 1")
    assert [v["id"] for v in body["variants"]] == [v1, v2]
    assert body["variants"][1] == {
        "id": v2,
        "product_id": p,
        "sku": "TEST-SKU-3",
        "attributes": {"size": "L"},
        "price": 200,
        "compare_at_price": None,
        "stock": 4,
        "weight_g": None,
    }
    assert body["images"] == [
        {"id": first, "url": "/a.jpg", "variant_id": v2, "sort_order": 0},
        {"id": second, "url": "/b.jpg", "variant_id": None, "sort_order": 1},
    ]
    assert (await api.get(f"/api/products/{body['slug']}")).status_code == 404


async def test_without_variants(api, admin, catalog):
    p = await catalog.product()

    body = (await api.get(f"/api/admin/products/{p}", headers=admin)).json()

    assert (body["min_price"], body["stock"], body["variants"]) == (0, 0, [])


async def test_unknown_id_is_404(api, admin):
    r = await api.get("/api/admin/products/999", headers=admin)

    assert error(r) == (404, "product_not_found")


@pytest.mark.parametrize("bad", ["abc", "0", "9223372036854775808"])
async def test_bad_id_is_422(api, admin, bad):
    r = await api.get(f"/api/admin/products/{bad}", headers=admin)

    assert error(r) == (422, "validation_error")
