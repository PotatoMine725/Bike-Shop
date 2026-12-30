import pytest

from .factories import add_brand, add_category, add_product


@pytest.fixture
async def shop(session_factory):
    road = await add_category(session_factory, "road", "Xe đạp road")
    brand = await add_brand(session_factory, "aerion", "Aerion")
    return session_factory, road, brand


async def test_list_only_active_products(api, shop):
    f, road, brand = shop
    await add_product(f, "visible", road, brand)
    await add_product(f, "hidden", road, brand, active=False)

    body = (await api.get("/api/products")).json()
    assert [i["slug"] for i in body["items"]] == ["visible"]
    assert body["total"] == 1


async def test_list_default_pagination_20_and_page_2(api, shop):
    f, road, brand = shop
    for i in range(25):
        await add_product(f, f"p{i:02d}", road, brand, age_minutes=i)

    first = (await api.get("/api/products")).json()
    assert (first["page"], first["page_size"], first["total"]) == (1, 20, 25)
    assert len(first["items"]) == 20
    second = (await api.get("/api/products", params={"page": 2})).json()
    assert len(second["items"]) == 5
    assert not {i["id"] for i in first["items"]} & {i["id"] for i in second["items"]}


async def test_list_item_shape_and_first_image(api, shop):
    f, road, brand = shop
    await add_product(
        f,
        "aerion-r7",
        road,
        brand,
        name="Aerion R7",
        variants=[(38_500_000, 0, "S"), (40_000_000, 3, "M")],
        images=["/img/1.jpg", "/img/2.jpg"],
    )

    (item,) = (await api.get("/api/products")).json()["items"]
    assert item == {
        "id": item["id"],
        "slug": "aerion-r7",
        "name": "Aerion R7",
        "brand": "Aerion",
        "brand_slug": "aerion",
        "category": "Xe đạp road",
        "category_slug": "road",
        "min_price": 38_500_000,
        "in_stock": True,
        "image_url": "/img/1.jpg",
    }


async def test_list_image_url_null_without_images(api, shop):
    f, road, brand = shop
    await add_product(f, "noimg", road, brand)
    (item,) = (await api.get("/api/products")).json()["items"]
    assert item["image_url"] is None


async def test_list_excludes_products_without_variants(api, shop):
    f, road, brand = shop
    await add_product(f, "empty", road, brand, variants=[])
    await add_product(f, "ok", road, brand)
    body = (await api.get("/api/products")).json()
    assert [i["slug"] for i in body["items"]] == ["ok"]
    assert body["total"] == 1


async def test_page_size_max_100(api, shop):
    r = await api.get("/api/products", params={"page_size": 100})
    assert r.status_code == 200
    assert r.json()["page_size"] == 100


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"page_size": 101}, "page_size"),
        ({"page_size": 0}, "page_size"),
        ({"page": 0}, "page"),
        ({"page": -1}, "page"),
        ({"page": "abc"}, "page"),
        ({"page": 10_001}, "page"),
    ],
)
async def test_invalid_paging_returns_422(api, params, field):
    r = await api.get("/api/products", params=params)
    assert r.status_code == 422
    body = r.json()
    assert set(body) == {"code", "message"}
    assert body["code"] == "validation_error"
    assert body["message"].startswith(f"{field}:")


async def test_page_past_last_returns_empty_with_total(api, shop):
    f, road, brand = shop
    for i in range(25):
        await add_product(f, f"p{i:02d}", road, brand)
    body = (await api.get("/api/products", params={"page": 5})).json()
    assert (body["items"], body["total"], body["page"]) == ([], 25, 5)


async def test_nul_in_slug_is_404(api):
    r = await api.get("/api/products/a%00")

    assert r.status_code == 404, r.text
    assert r.json()["code"] == "product_not_found"
