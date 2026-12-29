import os
import subprocess
import sys
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
import redis.asyncio as aioredis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

BACKEND = Path(__file__).resolve().parents[2]

CATALOG_TABLES = ("categories", "brands", "products", "product_variants", "product_images")


def alembic(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env={**os.environ},
        check=True,
        capture_output=True,
        text=True,
    )


@pytest.fixture(scope="session")
def migrated_db() -> None:
    """Schema comes from the real migrations, so tests catch migration bugs too."""
    alembic("upgrade", "head")


@pytest.fixture
async def engine(migrated_db):
    eng = create_async_engine(get_settings().database_url, poolclass=NullPool)
    yield eng
    await eng.dispose()


@pytest.fixture
async def db_session(engine) -> AsyncIterator[AsyncSession]:
    """One transaction per test, rolled back at the end (code under test may `commit()`:
    it only releases a savepoint)."""
    async with engine.connect() as conn:
        trans = await conn.begin()
        session = AsyncSession(bind=conn, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            await session.close()
            await trans.rollback()


@pytest.fixture
async def session_factory(engine):
    """Real committing sessions for code that opens its own transactions (seed).
    Catalog tables are emptied before and after, so each test starts from an empty catalog."""
    factory = async_sessionmaker(engine, expire_on_commit=False)
    await _truncate_catalog(factory)
    yield factory
    await _truncate_catalog(factory)


async def _truncate_catalog(factory) -> None:
    async with factory() as s:
        await s.execute(text(f"TRUNCATE {', '.join(CATALOG_TABLES)} RESTART IDENTITY CASCADE"))
        await s.commit()


@pytest.fixture
async def redis_client():
    client = aioredis.from_url(get_settings().redis_url)
    await client.flushdb()
    yield client
    await client.flushdb()
    await client.aclose()


@pytest.fixture
async def api(session_factory, redis_client):
    """HTTP client on the real app; `lifespan` does not run, so state is set here."""
    from app.main import app

    app.state.session_factory = session_factory
    app.state.redis = redis_client
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c
