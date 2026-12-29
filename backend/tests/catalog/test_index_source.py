"""The real `ProductIndexSource`: what the chatbot indexer reads from the catalog."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.modules.catalog.models import Product
from app.modules.catalog.service import SqlCatalogService
from app.modules.chatbot.chunker import ProductIndexView
from app.modules.chatbot.services import ProductIndexSource, get_product_index_source

from .factories import add_brand, add_category, add_product


@pytest.fixture
async def shop(session_factory):
    road = await add_category(session_factory, "road", "Xe đạp road")
    brand = await add_brand(session_factory, "aerion", "Aerion")
    return session_factory, road, brand


@pytest.fixture
def source(session_factory) -> ProductIndexSource:
    return SqlCatalogService(session_factory)


async def test_get_for_index_has_only_non_live_fields(source, shop):
    f, road, brand = shop
    p = await add_product(
        f,
        "r5",
        road,
        brand,
        name="Aerion R5",
        description="Xe đua nhẹ.",
        specs={"Khung": "Carbon"},
        variants=[(5_000_000, 3, "M")],
    )
    view = await source.get_for_index(p.id)
    assert view == ProductIndexView(
        id=p.id,
        name="Aerion R5",
        type="bike",
        category_name="Xe đạp road",
        category_slug="road",
        brand_name="Aerion",
        brand_slug="aerion",
        specs={"Khung": "Carbon"},
        description="Xe đua nhẹ.",
    )


async def test_get_for_index_none_for_hidden_or_missing(source, shop):
    f, road, brand = shop
    hidden = await add_product(f, "h", road, brand, active=False)
    assert await source.get_for_index(hidden.id) is None
    assert await source.get_for_index(999_999) is None


async def test_list_active_ids_skips_hidden(source, shop):
    f, road, brand = shop
    a = await add_product(f, "a", road, brand)
    await add_product(f, "off", road, brand, active=False)
    b = await add_product(f, "b", road, brand)
    assert await source.list_active_ids() == sorted([a.id, b.id])


async def test_list_changed_since_none_includes_hidden_products(source, shop):
    f, road, brand = shop
    a = await add_product(f, "a", road, brand)
    off = await add_product(f, "off", road, brand, active=False)
    changed = await source.list_changed_since(None)
    assert sorted(i for i, _ in changed) == sorted([a.id, off.id])
    assert all(t.tzinfo is not None for _, t in changed)


async def test_list_changed_since_returns_only_newer_products(source, shop):
    f, road, brand = shop
    old = await add_product(f, "old", road, brand)
    cutoff = datetime.now(UTC)
    new = await add_product(f, "new", road, brand)
    assert [i for i, _ in await source.list_changed_since(cutoff)] == [new.id]
    # Hiding a product bumps `updated_at` (trigger), so the reconcile job sees it.
    async with f() as s:
        await s.execute(update(Product).where(Product.id == old.id).values(is_active=False))
        await s.commit()
    assert sorted(i for i, _ in await source.list_changed_since(cutoff)) == sorted([old.id, new.id])
    assert await source.list_changed_since(datetime.now(UTC) + timedelta(hours=1)) == []


async def test_default_source_is_the_catalog(session_factory):
    assert isinstance(get_product_index_source(session_factory), SqlCatalogService)
