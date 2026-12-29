"""The real service must answer like the chatbot's fixture-backed fake on the real seed file
(except `query` and ordering, see the spec's "Khác bản giả")."""

import pytest

from app.modules.catalog.seed import DEFAULT_SEED_PATH, seed_catalog
from app.modules.catalog.service import SqlCatalogService
from app.modules.chatbot.fake_services import FakeCatalog

NONE = dict(query=None, category=None, brand=None, min_price=None, max_price=None, size=None)

CASES = [
    {},
    {"category": "road"},
    {"category": "road", "size": "xl"},
    {"size": "XS"},
    {"max_price": 3_000_000},
    {"min_price": 30_000_000},
    {"brand": "bambino"},
    {"category": "helmet", "min_price": 500_000, "max_price": 800_000},
    {"category": "mtb", "size": "M", "max_price": 20_000_000},
]


@pytest.mark.parametrize("case", CASES, ids=lambda c: str(c) or "all")
async def test_matches_fake_catalog(session_factory, case):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    kwargs = {**NONE, **case, "limit": 100}
    real = {
        p.id: (p.min_price, p.in_stock)
        for p in await SqlCatalogService(session_factory).search(**kwargs)
    }
    fake = {p.id: (p.min_price, p.in_stock) for p in await FakeCatalog().search(**kwargs)}
    assert real == fake
    assert (case == {}) or real  # every case is expected to find something


async def test_parent_category_includes_children_unlike_fake(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    svc = SqlCatalogService(session_factory)
    bikes = await svc.search(**{**NONE, "category": "xe-dap", "limit": 100})
    road = await svc.search(**{**NONE, "category": "road", "limit": 100})
    assert len(bikes) > len(road) > 0
