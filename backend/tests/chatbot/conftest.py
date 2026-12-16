import os
import subprocess
import sys
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
import redis.asyncio as aioredis
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

BACKEND = Path(__file__).resolve().parents[2]


def alembic(*args: str) -> None:
    subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env={**os.environ},
        check=True,
        capture_output=True,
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
    """Real committing sessions for code that opens its own transactions (reindex).
    Tables the tests touch are emptied afterwards."""
    factory = async_sessionmaker(engine, expire_on_commit=False)
    yield factory
    async with factory() as s:
        await s.execute(_truncate())
        await s.commit()


def _truncate():
    from sqlalchemy import text

    return text(
        "TRUNCATE kb_chunks, kb_documents, chat_messages, chat_sessions RESTART IDENTITY CASCADE"
    )


@pytest.fixture
async def redis_client() -> AsyncIterator[aioredis.Redis]:
    client = aioredis.from_url(get_settings().redis_url)
    await client.flushdb()
    yield client
    await client.flushdb()
    await client.aclose()
