import pytest

from .factories import add_brand, add_category, add_product


@pytest.fixture
async def shop(session_factory):
    road = await add_category(session_factory, "road", "Xe đạp road")
    brand = await add_brand(session_factory, "aerion", "Aerion")
    return session_factory, road, brand


async def order(api, **params):
    body = (await api.get("/api/products", params=params)).json()
    return [i["slug"] for i in body["items"]]


async def test_sort_newest_default_with_id_tiebreak(api, shop):
    f, road, brand = shop
    await add_product(f, "old", road, brand, age_minutes=10)
    await add_product(f, "new", road, brand, age_minutes=1)
    await add_product(f, "same-a", road, brand, age_minutes=5)
    await add_product(f, "same-b", road, brand, age_minutes=5)  # higher id wins the tie
    expected = ["new", "same-b", "same-a", "old"]
    assert await order(api) == expected
    assert await order(api, sort="newest") == expected


async def test_sort_price_asc_desc(api, shop):
    f, road, brand = shop
    await add_product(f, "b", road, brand, variants=[(5, 1, "M")])
    await add_product(f, "a", road, brand, variants=[(9, 1, "M")])
    await add_product(f, "c", road, brand, variants=[(5, 1, "M")])  # ties with b: id ascending
    assert await order(api, sort="price_asc") == ["b", "c", "a"]
    assert await order(api, sort="price_desc") == ["a", "b", "c"]


async def test_sort_price_uses_size_adjusted_price(api, shop):
    f, road, brand = shop
    await add_product(f, "x", road, brand, variants=[(1, 1, "S"), (50, 1, "L")])
    await add_product(f, "y", road, brand, variants=[(10, 1, "L")])
    assert await order(api, sort="price_asc") == ["x", "y"]
    assert await order(api, sort="price_asc", frame_size="L") == ["y", "x"]


async def test_unknown_sort_422(api):
    r = await api.get("/api/products", params={"sort": "popular"})
    assert r.status_code == 422
    assert r.json()["message"].startswith("sort:")


async def test_pages_do_not_overlap_with_equal_created_at(api, shop):
    f, road, brand = shop
    for i in range(7):
        await add_product(f, f"p{i}", road, brand, age_minutes=0)
    seen = []
    for page in (1, 2, 3, 4):
        seen += await order(api, page=page, page_size=2)
    assert len(seen) == 7 and len(set(seen)) == 7


# --- search ---------------------------------------------------------------------------------


@pytest.mark.parametrize("q", ["xe dia hinh", "XE ĐỊA HÌNH", "xe địa hình"])
async def test_search_unaccented_and_case_insensitive(api, shop, q):
    f, road, brand = shop
    await add_product(f, "mtb", road, brand, name="Nordway X5", description="Xe địa hình bền")
    await add_product(f, "road", road, brand, name="Aerion R7", description="Xe đua carbon")
    assert await order(api, q=q) == ["mtb"]


async def test_search_matches_name_too(api, shop):
    f, road, brand = shop
    await add_product(f, "a", road, brand, name="Aerion R7 Carbon")
    await add_product(f, "b", road, brand, name="Nordway X5")
    assert await order(api, q="carbon") == ["a"]


@pytest.mark.parametrize("q", ["", "   "])
async def test_search_blank_q_ignored(api, shop, q):
    f, road, brand = shop
    await add_product(f, "a", road, brand)
    assert await order(api, q=q) == ["a"]


async def test_search_punctuation_only_does_not_error(api, shop):
    f, road, brand = shop
    await add_product(f, "a", road, brand)
    r = await api.get("/api/products", params={"q": "!!! '\" &|"})
    assert r.status_code == 200


async def test_search_too_long_422(api):
    r = await api.get("/api/products", params={"q": "x" * 201})
    assert r.status_code == 422


async def test_search_combines_with_category(api, session_factory):
    f = session_factory
    road = await add_category(f, "road", "Road")
    mtb = await add_category(f, "mtb", "MTB")
    brand = await add_brand(f, "aerion")
    await add_product(f, "r", road, brand, description="nhẹ")
    await add_product(f, "m", mtb, brand, description="nhẹ")
    assert await order(api, q="nhe", category="mtb") == ["m"]


# --- detail ---------------------------------------------------------------------------------


async def test_detail_returns_variants_images_specs(api, shop):
    f, road, brand = shop
    p = await add_product(
        f,
        "aerion-r7",
        road,
        brand,
        name="Aerion R7",
        description="Mô tả",
        specs={"Khung": "Carbon"},
        variants=[(38_500_000, 3, "S", "Đen"), (40_000_000, 0, "M", "Đen")],
        images=["/a.jpg", "/b.jpg"],
    )
    r = await api.get("/api/products/aerion-r7")
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == p.id and body["slug"] == "aerion-r7"
    assert (body["brand"], body["brand_slug"]) == ("Aerion", "aerion")
    assert (body["category"], body["category_slug"]) == ("Xe đạp road", "road")
    assert body["description"] == "Mô tả" and body["specs"] == {"Khung": "Carbon"}
    assert (body["min_price"], body["in_stock"], body["avg_rating"]) == (38_500_000, True, None)
    assert body["image_url"] == "/a.jpg"
    assert body["images"] == [
        {"url": "/a.jpg", "variant_id": None},
        {"url": "/b.jpg", "variant_id": None},
    ]
    assert [v["sku"] for v in body["variants"]] == ["aerion-r7-0", "aerion-r7-1"]
    assert body["variants"][0] == {
        "id": body["variants"][0]["id"],
        "sku": "aerion-r7-0",
        "attributes": {"size": "S", "color": "Đen"},
        "price": 38_500_000,
        "compare_at_price": None,
        "stock": 3,
    }
    assert body["variants"][1]["stock"] == 0  # sold-out sizes are still listed


async def test_detail_avg_rating_is_float(api, shop):
    f, road, brand = shop
    await add_product(f, "rated", road, brand, avg_rating=4.5)
    body = (await api.get("/api/products/rated")).json()
    assert body["avg_rating"] == 4.5 and isinstance(body["avg_rating"], float)


@pytest.mark.parametrize("slug", ["nope", "hidden", "x" * 300])
async def test_detail_missing_or_hidden_404(api, shop, slug):
    f, road, brand = shop
    await add_product(f, "hidden", road, brand, active=False)
    r = await api.get(f"/api/products/{slug}")
    assert r.status_code == 404
    assert r.json() == {"code": "product_not_found", "message": "Không tìm thấy sản phẩm."}


async def test_detail_product_without_variants(api, shop):
    f, road, brand = shop
    await add_product(f, "empty", road, brand, variants=[])
    body = (await api.get("/api/products/empty")).json()
    assert (body["variants"], body["in_stock"]) == ([], False)
