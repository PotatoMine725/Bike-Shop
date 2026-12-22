"""users.id: INTEGER -> UUID string (issue #40). Runs the real migrations on a throwaway
database, so the shared test database is never touched."""

import os
import subprocess
import sys
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

BACKEND = Path(__file__).resolve().parents[2]
BEFORE_UUID = "b2d4f6h8j102"  # users.id is BIGINT with a sequence
UUID_MIGRATION = "c3e5g7i9k103"


def alembic(url: URL, *args: str) -> None:
    env = {**os.environ, "DATABASE_URL": url.render_as_string(hide_password=False)}
    done = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
    )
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


async def id_default(engine: AsyncEngine) -> str | None:
    async with engine.connect() as conn:
        return await conn.scalar(
            text(
                "SELECT column_default FROM information_schema.columns "
                "WHERE table_name = 'users' AND column_name = 'id'"
            )
        )


async def sequences(engine: AsyncEngine) -> list[str]:
    async with engine.connect() as conn:
        rows = await conn.execute(text("SELECT sequencename FROM pg_sequences"))
        return [r[0] for r in rows if r[0] == "users_id_seq"]


async def roles_by_username(engine: AsyncEngine) -> dict[str, str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT u.username, ur.role_name FROM users u "
                "JOIN user_roles ur ON ur.user_id = u.id"
            )
        )
        return {r[0]: r[1] for r in rows}


async def seed_legacy_users(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.execute(text("INSERT INTO roles (name) VALUES ('customer'), ('admin')"))
        await conn.execute(
            text("INSERT INTO users (username, password_hash) VALUES ('an', 'x'), ('binh', 'y')")
        )
        await conn.execute(
            text(
                "INSERT INTO user_roles (user_id, role_name) "
                "SELECT id, CASE username WHEN 'an' THEN 'customer' ELSE 'admin' END FROM users"
            )
        )


async def test_upgrade_keeps_roles_and_turns_ids_into_uuids(scratch_url, scratch):
    alembic(scratch_url, "upgrade", BEFORE_UUID)
    await seed_legacy_users(scratch)

    alembic(scratch_url, "upgrade", "head")

    async with scratch.connect() as conn:
        ids = [r[0] for r in await conn.execute(text("SELECT id FROM users"))]
    assert len(ids) == 2
    for value in ids:
        assert str(uuid.UUID(value)) == value
    assert await roles_by_username(scratch) == {"an": "customer", "binh": "admin"}


async def test_upgrade_leaves_no_default_or_sequence_on_users_id(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")

    assert await id_default(scratch) is None
    assert await sequences(scratch) == []


async def test_cleanup_repairs_a_database_that_ran_the_old_migration(scratch_url, scratch):
    alembic(scratch_url, "upgrade", UUID_MIGRATION)
    async with scratch.begin() as conn:  # the state the old c3e5 left behind
        await conn.execute(text("CREATE SEQUENCE IF NOT EXISTS users_id_seq OWNED BY users.id"))
        await conn.execute(
            text("ALTER TABLE users ALTER COLUMN id SET DEFAULT nextval('users_id_seq')")
        )

    alembic(scratch_url, "upgrade", "head")

    assert await id_default(scratch) is None
    assert await sequences(scratch) == []


async def test_downgrade_works_with_uuid_users(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")
    async with scratch.begin() as conn:
        await conn.execute(text("INSERT INTO roles (name) VALUES ('customer')"))
        for name in ("an", "binh"):
            await conn.execute(
                text("INSERT INTO users (id, username, password) VALUES (:id, :u, 'x')"),
                {"id": str(uuid.uuid4()), "u": name},
            )
        await conn.execute(
            text("INSERT INTO user_roles (user_id, role_name) SELECT id, 'customer' FROM users")
        )

    alembic(scratch_url, "downgrade", BEFORE_UUID)

    async with scratch.begin() as conn:
        kind = await conn.scalar(
            text(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_name = 'users' AND column_name = 'id'"
            )
        )
        assert kind == "bigint"
        assert sorted(r[0] for r in await conn.execute(text("SELECT id FROM users"))) == [1, 2]
        assert await roles_by_username(scratch) == {"an": "customer", "binh": "customer"}
        new_id = await conn.scalar(
            text("INSERT INTO users (username, password_hash) VALUES ('chi', 'x') RETURNING id")
        )
        assert new_id == 3


def test_there_is_a_single_alembic_head():
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1
