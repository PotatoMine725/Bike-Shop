import pytest

from app.modules.chatbot.fake_services import (
    CUSTOMER_A_ID,
    CUSTOMER_B_ID,
    FakeCatalog,
    FakeOrders,
    sample_orders,
)
from app.modules.chatbot.services import (
    CatalogService,
    OrderService,
    ProductIndexSource,
    get_catalog_service,
    get_order_service,
)


@pytest.fixture
def catalog() -> FakeCatalog:
    return FakeCatalog()


async def search(catalog, **kw):
    return await catalog.search(**{"limit": 50, **kw})


async def test_fake_search_filters_by_price_category_size(catalog):
    road = await search(catalog, category="road")
    assert road and all(p.category == "Xe đạp road" for p in road)
    cheap = await search(catalog, max_price=3_000_000)
    assert cheap and all(p.min_price <= 3_000_000 for p in cheap)
    pricey = await search(catalog, min_price=30_000_000)
    assert pricey and all(p.min_price >= 30_000_000 for p in pricey)
    by_brand = await search(catalog, brand="bambino")
    assert {p.brand for p in by_brand} == {"Bambino"}
    sized = await search(catalog, category="road", size="xl")
    assert 0 < len(sized) < len(road)
    assert [p.name for p in await search(catalog, query="xe carbon")] == ["Aerion R7 Carbon"]
    helmets = await search(catalog, query="MU BAO HIEM")  # accents and case are ignored
    assert [p.name for p in helmets] == ["Mũ Safeguard Urban", "Mũ Safeguard Pro Road"]
    assert (
        len(
            await catalog.search(
                query=None,
                category=None,
                brand=None,
                min_price=None,
                max_price=None,
                size=None,
                limit=3,
            )
        )
        == 3
    )


async def test_fake_search_skips_inactive(catalog):
    names = [p.name for p in await search(catalog)]
    assert not any("ngừng bán" in n for n in names)
    assert len(names) == 29


async def test_fake_search_size_changes_in_stock(catalog):
    # Aerion R7 Carbon: XS and XL are sold out, M is in stock.
    r7 = lambda items: next(p for p in items if p.name == "Aerion R7 Carbon")  # noqa: E731
    assert r7(await search(catalog, category="road")).in_stock is True
    assert r7(await search(catalog, category="road", size="XS")).in_stock is False
    assert r7(await search(catalog, category="road", size="M")).in_stock is True


async def test_fake_detail_returns_none_for_inactive_or_missing(catalog):
    assert await catalog.get_detail(30) is None  # hidden product
    assert await catalog.get_detail(9999) is None
    detail = await catalog.get_detail(1)
    assert (
        detail.name == "Aerion R7 Carbon" and detail.variants and detail.specs["Khung"] == "Carbon"
    )
    assert detail.min_price == min(v.price for v in detail.variants)


async def test_fake_orders_only_returns_for_owner():
    orders = FakeOrders(sample_orders())
    assert (await orders.get_for_user("BK2612-0042", CUSTOMER_A_ID)).code == "BK2612-0042"
    assert await orders.get_for_user("BK2612-0042", CUSTOMER_B_ID) is None
    assert await orders.get_for_user("BK2612-9999", CUSTOMER_A_ID) is None


async def test_fake_catalog_implements_index_source(catalog):
    assert len(await catalog.list_active_ids()) == 29
    changed = await catalog.list_changed_since(None)
    assert len(changed) == 30 and 30 in {i for i, _ in changed}  # hidden product included
    assert await catalog.list_changed_since(changed[0][1]) == []
    view = await catalog.get_for_index(1)
    assert view.category_slug == "road" and view.brand_slug == "aerion"
    assert await catalog.get_for_index(30) is None


def test_dependencies_return_the_fakes():
    catalog: CatalogService = get_catalog_service()
    orders: OrderService = get_order_service()
    source: ProductIndexSource = get_catalog_service()  # same object serves the indexer
    assert isinstance(catalog, FakeCatalog) and isinstance(orders, FakeOrders) and source
