"""Fixtures for migration tests: each test gets its own throwaway database, so the shared
test database is never touched."""

import os
import subprocess
import sys
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

BACKEND = Path(__file__).resolve().parents[2]


def run_alembic(url: URL, *args: str) -> subprocess.CompletedProcess[str]:
    """Run alembic against `url` and return the result, whether or not it succeeded."""
    env = {**os.environ, "DATABASE_URL": url.render_as_string(hide_password=False)}
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
    )


def alembic(url: URL, *args: str) -> None:
    done = run_alembic(url, *args)
    assert done.returncode == 0, done.stderr


@pytest.fixture
async def scratch_url() -> AsyncIterator[URL]:
    base = make_url(get_settings().database_url)
    name = f"migr_{uuid.uuid4().hex[:10]}"
    admin = create_async_engine(
        base.set(database="postgres"), isolation_level="AUTOCOMMIT", poolclass=NullPool
    )
    async with admin.connect() as conn:
        await conn.execute(text(f'CREATE DATABASE "{name}"'))
    try:
        yield base.set(database=name)
    finally:
        async with admin.connect() as conn:
            await conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        await admin.dispose()


@pytest.fixture
async def scratch(scratch_url: URL) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(scratch_url, poolclass=NullPool)
    yield engine
    await engine.dispose()
