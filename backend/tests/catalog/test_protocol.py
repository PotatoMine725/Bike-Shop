import inspect

import pytest

from app.modules.catalog.service import SqlCatalogService
from app.modules.chatbot.services import CatalogService, ProductDetail, ProductSummary

from .factories import add_brand, add_category, add_product


@pytest.fixture
async def svc(session_factory):
    return SqlCatalogService(session_factory)


@pytest.fixture
async def shop(session_factory):
    road = await add_category(session_factory, "road", "Xe đạp road")
    brand = await add_brand(session_factory, "aerion", "Aerion")
    return session_factory, road, brand


def _params(fn):
    return {n: p.kind for n, p in inspect.signature(fn).parameters.items() if n != "self"}


@pytest.mark.parametrize("name", ["search", "get_detail"])
def test_service_signature_matches_protocol(name):
    assert _params(getattr(SqlCatalogService, name)) == _params(getattr(CatalogService, name))


async def search(svc, **kw):
    base = dict(query=None, category=None, brand=None, min_price=None, max_price=None, size=None)
    return await svc.search(**{**base, "limit": 50, **kw})


async def test_search_returns_summaries_with_size_adjusted_price(svc, shop):
    f, road, brand = shop
    await add_product(f, "p", road, brand, variants=[(5, 0, "S"), (9, 3, "L")])
    (item,) = await search(svc, size="s")
    assert isinstance(item, ProductSummary)
    assert (item.min_price, item.in_stock) == (5, False)
    assert (item.brand, item.category) == ("Aerion", "Xe đạp road")


async def test_search_filters_and_query(svc, shop):
    f, road, brand = shop
    await add_product(f, "a", road, brand, name="Xe địa hình", variants=[(5, 1, "M")])
    await add_product(f, "b", road, brand, name="Xe đua", variants=[(50, 1, "M")])
    assert [p.slug for p in await search(svc, query="dia hinh")] == ["a"]
    assert [p.slug for p in await search(svc, min_price=10)] == ["b"]
    assert [p.slug for p in await search(svc, category="road", brand="aerion", max_price=10)] == [
        "a"
    ]


async def test_search_with_a_budget_returns_the_products_closest_to_it(svc, shop):
    f, road, brand = shop
    await add_product(f, "bike", road, brand, variants=[(70, 1, "M")])
    await add_product(f, "bell", road, brand, variants=[(5, 1, "M")])  # newer than the bike
    assert [p.slug for p in await search(svc, max_price=80, limit=1)] == ["bike"]
    assert [p.slug for p in await search(svc, limit=1)] == ["bell"]  # no budget: newest


@pytest.mark.parametrize(("limit", "expected"), [(2, 2), (0, 1), (-5, 1), (10_000, 3)])
async def test_search_limit_clamped(svc, shop, limit, expected):
    f, road, brand = shop
    for i in range(3):
        await add_product(f, f"p{i}", road, brand)
    assert len(await search(svc, limit=limit)) == expected


async def test_get_detail_by_id(svc, shop):
    f, road, brand = shop
    p = await add_product(f, "p", road, brand, variants=[(5, 1, "S"), (9, 1, "L")])
    detail = await svc.get_detail(p.id)
    assert isinstance(detail, ProductDetail)
    assert detail.slug == "p" and len(detail.variants) == 2


async def test_get_detail_none_for_missing_or_hidden(svc, shop):
    f, road, brand = shop
    hidden = await add_product(f, "h", road, brand, active=False)
    assert await svc.get_detail(hidden.id) is None
    assert await svc.get_detail(999_999) is None
