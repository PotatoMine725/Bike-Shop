import httpx
import pytest
import redis.asyncio as aioredis

from app.main import app
from app.modules.catalog.cache import BRANDS_KEY, CATEGORIES_KEY, invalidate_catalog_cache

from .factories import add_brand, add_category
from .querycount import count_queries


async def test_categories_cached_second_call_no_db_query(api, engine, session_factory):
    await add_category(session_factory, "xe-dap", "Xe đạp")
    first = await api.get("/api/categories")
    with count_queries(engine) as stmts:
        second = await api.get("/api/categories")
    assert second.json() == first.json()
    assert stmts == []


async def test_brands_cached(api, engine, session_factory):
    await add_brand(session_factory, "aerion", "Aerion")
    await api.get("/api/brands")
    await add_brand(session_factory, "nordway", "Nordway")  # not visible until cache expires
    body = (await api.get("/api/brands")).json()
    assert [b["slug"] for b in body] == ["aerion"]


@pytest.mark.parametrize(
    ("path", "key"), [("/api/categories", CATEGORIES_KEY), ("/api/brands", BRANDS_KEY)]
)
async def test_cache_ttl_at_most_300(api, redis_client, path, key):
    await api.get(path)
    ttl = await redis_client.ttl(key)
    assert 0 < ttl <= 300


async def test_invalidate_forces_db_read(api, redis_client, session_factory):
    await add_brand(session_factory, "aerion", "Aerion")
    await api.get("/api/brands")
    await add_brand(session_factory, "nordway", "Nordway")
    await invalidate_catalog_cache(redis_client)
    assert await redis_client.exists(BRANDS_KEY, CATEGORIES_KEY) == 0
    body = (await api.get("/api/brands")).json()
    assert [b["slug"] for b in body] == ["aerion", "nordway"]


async def test_redis_down_falls_back_to_db(session_factory):
    dead = aioredis.from_url("redis://127.0.0.1:1/0", socket_connect_timeout=1)
    await add_category(session_factory, "xe-dap", "Xe đạp")
    app.state.session_factory = session_factory
    app.state.redis = dead
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/categories")
    await dead.aclose()
    assert r.status_code == 200
    assert [n["slug"] for n in r.json()] == ["xe-dap"]
