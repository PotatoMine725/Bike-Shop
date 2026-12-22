import pytest
from sqlalchemy import text

from .test_models import make_product

MATCH_SQL = text(
    "SELECT slug FROM products "
    "WHERE search_vector @@ websearch_to_tsquery('simple', immutable_unaccent(lower(:q)))"
)


@pytest.mark.parametrize("query", ["xe dia hinh", "xe địa hình"])
async def test_search_vector_matches_unaccented_query(db_session, query):
    await make_product(db_session, "mtb", name="Xe địa hình Nordway", description="Khung nhôm")
    await make_product(db_session, "road", name="Xe road Aerion", description="Khung carbon")

    rows = (await db_session.execute(MATCH_SQL, {"q": query})).scalars().all()
    assert rows == ["test-mtb"]


async def test_search_vector_includes_description(db_session):
    await make_product(db_session, "desc", name="Nordway X5", description="Xe địa hình bền bỉ")
    await make_product(db_session, "other", name="Aerion R7", description="Xe đua")

    rows = (await db_session.execute(MATCH_SQL, {"q": "dia hinh"})).scalars().all()
    assert rows == ["test-desc"]
