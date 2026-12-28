import pytest

from .factories import add_brand, add_category, add_product


@pytest.fixture
async def tree(session_factory):
    """xe-dap > road, mtb; phu-kien > helmet; and a root-only `parts`."""
    f = session_factory
    xe = await add_category(f, "xe-dap", "Xe đạp")
    road = await add_category(f, "road", "Xe đạp road", parent=xe)
    mtb = await add_category(f, "mtb", "Xe đạp mtb", parent=xe)
    pk = await add_category(f, "phu-kien", "Phụ kiện")
    helmet = await add_category(f, "helmet", "Mũ", parent=pk)
    aerion = await add_brand(f, "aerion", "Aerion")
    nordway = await add_brand(f, "nordway", "Nordway")
    return f, {"xe": xe, "road": road, "mtb": mtb, "helmet": helmet}, aerion, nordway


async def slugs(api, **params):
    body = (await api.get("/api/products", params=params)).json()
    return sorted(i["slug"] for i in body["items"])


async def test_filter_parent_category_includes_children(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "r1", c["road"], aerion)
    await add_product(f, "m1", c["mtb"], aerion)
    await add_product(f, "h1", c["helmet"], aerion)
    assert await slugs(api, category="xe-dap") == ["m1", "r1"]


async def test_filter_leaf_category_only(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "r1", c["road"], aerion)
    await add_product(f, "m1", c["mtb"], aerion)
    assert await slugs(api, category="road") == ["r1"]


async def test_filter_product_directly_in_parent(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "direct", c["xe"], aerion)
    assert await slugs(api, category="xe-dap") == ["direct"]


async def test_unknown_category_returns_empty(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "r1", c["road"], aerion)
    r = await api.get("/api/products", params={"category": "nope"})
    assert r.status_code == 200
    assert (r.json()["items"], r.json()["total"]) == ([], 0)


async def test_filter_brand(api, tree):
    f, c, aerion, nordway = tree
    await add_product(f, "a1", c["road"], aerion)
    await add_product(f, "n1", c["road"], nordway)
    assert await slugs(api, brand="nordway") == ["n1"]


async def test_unknown_brand_returns_empty(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "a1", c["road"], aerion)
    assert await slugs(api, brand="nope") == []


# --- frame_size -----------------------------------------------------------------------------


async def test_frame_size_changes_min_price_and_in_stock(api, tree):
    f, c, aerion, _ = tree
    await add_product(
        f, "p", c["road"], aerion, variants=[(10_000_000, 0, "S"), (12_000_000, 4, "M")]
    )

    async def item(**params):
        return (await api.get("/api/products", params=params)).json()["items"][0]

    s = await item(frame_size="S")
    assert (s["min_price"], s["in_stock"]) == (10_000_000, False)
    m = await item(frame_size="M")
    assert (m["min_price"], m["in_stock"]) == (12_000_000, True)
    none = await item()
    assert (none["min_price"], none["in_stock"]) == (10_000_000, True)


async def test_frame_size_excludes_products_without_that_size(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "p", c["road"], aerion, variants=[(1, 1, "S")])
    assert await slugs(api, frame_size="XXL") == []


@pytest.mark.parametrize(("stored", "asked"), [("M", "m"), ("Một cỡ", "mot co"), ("S/M", "s/m")])
async def test_frame_size_case_and_accent_insensitive(api, tree, stored, asked):
    f, c, aerion, _ = tree
    await add_product(f, "p", c["road"], aerion, variants=[(1, 1, stored)])
    assert await slugs(api, frame_size=asked) == ["p"]


async def test_frame_size_ignores_variants_without_size_key(api, tree):
    f, c, aerion, _ = tree
    await add_product(f, "light", c["helmet"], aerion, variants=[(1, 1, None)])
    assert await slugs(api, frame_size="M") == []


# --- price ----------------------------------------------------------------------------------


async def test_filter_min_max_price(api, tree):
    f, c, aerion, _ = tree
    for slug, price in [("cheap", 1_000_000), ("mid", 5_000_000), ("pricey", 9_000_000)]:
        await add_product(f, slug, c["road"], aerion, variants=[(price, 1, "M")])
    assert await slugs(api, min_price=5_000_000) == ["mid", "pricey"]
    assert await slugs(api, max_price=5_000_000) == ["cheap", "mid"]
    assert await slugs(api, min_price=2_000_000, max_price=6_000_000) == ["mid"]


async def test_price_filter_uses_size_adjusted_price(api, tree):
    f, c, aerion, _ = tree
    await add_product(
        f, "p", c["road"], aerion, variants=[(5_000_000, 1, "S"), (9_000_000, 1, "L")]
    )
    assert await slugs(api, min_price=6_000_000) == []  # lowest overall is 5tr
    assert await slugs(api, min_price=6_000_000, frame_size="L") == ["p"]


@pytest.mark.parametrize(
    "params",
    [{"min_price": 10, "max_price": 5}, {"min_price": -1}, {"max_price": -1}],
)
async def test_invalid_price_range_422(api, params):
    r = await api.get("/api/products", params=params)
    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"


@pytest.mark.parametrize("param", ["q", "category", "brand", "frame_size"])
async def test_nul_in_filter_is_422(api, param):
    r = await api.get("/api/products", params={param: "a\x00b"})

    assert r.status_code == 422, r.text
    assert r.json()["code"] == "validation_error"
    assert r.json()["message"].startswith(f"{param}:")
