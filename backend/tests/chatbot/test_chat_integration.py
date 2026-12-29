"""Chatbot against the real catalog (plan Task 24, products): a product created through the
catalog is indexed, found by retrieval and by the chat tools, and disappears as soon as it is
hidden, even before its reindex has run. Orders are not covered: they stay fixture-backed."""

import pytest
from sqlalchemy import text, update

from app.modules.catalog.models import Product
from app.modules.catalog.service import SqlCatalogService
from app.modules.chatbot.fake_services import FakeOrders
from app.modules.chatbot.indexing import reindex_document
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.retrieval import hybrid_search
from app.modules.chatbot.services import get_catalog_service, get_product_index_source
from app.modules.chatbot.size_chart import load_size_chart
from app.modules.chatbot.tools import ToolContext, execute_tool
from tests.catalog.factories import add_brand, add_category, add_product

EMB = FakeProvider()
MODEL = "fake-embed-1"
KW = dict(top_k=8, context_chunks=5, min_sim=1.5, embed_timeout=2.0)  # text branch only
QUERY = "khung carbon aerion"


@pytest.fixture
async def shop(session_factory):
    """Catalog rows are committed (the services open their own sessions), so remove them."""
    road = await add_category(session_factory, "road", "Xe đạp road")
    brand = await add_brand(session_factory, "aerion", "Aerion")
    yield session_factory, road, brand
    async with session_factory() as s:
        await s.execute(
            text("TRUNCATE categories, brands, products, product_variants RESTART IDENTITY CASCADE")
        )
        await s.commit()


async def reindex(factory, product_id: int) -> str:
    return await reindex_document(
        factory,
        EMB,
        get_product_index_source(factory),
        "product",
        str(product_id),
        embed_model=MODEL,
    )


async def find(factory, query: str = QUERY) -> list[str]:
    async with factory() as s:
        return [c.title for c in await hybrid_search(s, EMB, query, previous_user_text=None, **KW)]


async def test_new_product_is_indexed_found_then_hidden(shop):
    f, road, brand = shop
    p = await add_product(
        f,
        "r5",
        road,
        brand,
        name="Aerion R5",
        description="Xe đua khung carbon siêu nhẹ.",
        variants=[(21_900_000, 3, "M")],
    )
    assert await find(f) == []  # nothing indexed yet

    assert await reindex(f, p.id) == "indexed"
    assert await find(f) == ["Aerion R5"]

    async with f() as s:  # hidden, but the reindex job has not run yet (CHAT-043)
        await s.execute(update(Product).where(Product.id == p.id).values(is_active=False))
        await s.commit()
    assert await find(f) == []

    assert await reindex(f, p.id) == "deleted"
    assert await find(f) == []


async def test_chat_tools_read_the_real_catalog(shop):
    f, road, brand = shop
    p = await add_product(f, "r5", road, brand, name="Aerion R5", variants=[(21_900_000, 3, "M")])
    ctx = ToolContext(
        user_id=None,
        catalog=get_catalog_service(f),
        orders=FakeOrders({}),
        size_chart=load_size_chart(),
    )
    assert isinstance(ctx.catalog, SqlCatalogService)

    found = await execute_tool("search_products", {"query": "Aerion", "limit": 5}, ctx)
    (item,) = found["items"]
    assert (item["product_id"], item["min_price"], item["in_stock"]) == (p.id, 21_900_000, True)
    assert item["url"] == "/products/r5"
    assert set(item) == {  # nothing of the catalog's extra fields reaches the model
        "product_id",
        "name",
        "brand",
        "category",
        "min_price",
        "in_stock",
        "image_url",
        "url",
    }

    detail = await execute_tool("get_product_detail", {"product_id": p.id}, ctx)
    assert detail["variants"][0]["stock"] == 3 and detail["url"] == "/products/r5"

    async with f() as s:
        await s.execute(update(Product).where(Product.id == p.id).values(is_active=False))
        await s.commit()
    assert (await execute_tool("search_products", {"query": "Aerion"}, ctx))["items"] == []
    gone = await execute_tool("get_product_detail", {"product_id": p.id}, ctx)
    assert gone["error"]["code"] == "not_found"
