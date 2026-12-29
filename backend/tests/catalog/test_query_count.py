from .factories import add_brand, add_category, add_product
from .querycount import count_queries


async def _populate(factory, n=25):
    road = await add_category(factory, "road", "Road")
    brand = await add_brand(factory, "aerion")
    for i in range(n):
        await add_product(
            factory,
            f"p{i:02d}",
            road,
            brand,
            variants=[(1_000_000 + i, 2, "S"), (2_000_000, 0, "M"), (3_000_000, 1, "L")],
            images=["/1.jpg", "/2.jpg"],
        )


async def test_list_query_count_constant(api, engine, session_factory):
    await _populate(session_factory)
    counts = {}
    for page_size in (5, 20):
        with count_queries(engine) as stmts:
            r = await api.get("/api/products", params={"page_size": page_size})
        assert len(r.json()["items"]) == page_size
        counts[page_size] = len(stmts)
    assert counts[5] == counts[20] <= 3


async def test_detail_query_count(api, engine, session_factory):
    await _populate(session_factory, n=1)
    with count_queries(engine) as stmts:
        r = await api.get("/api/products/p00")
    assert r.status_code == 200
    assert len(stmts) <= 3
