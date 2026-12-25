"""users.id: INTEGER -> UUID string (issue #40). Runs the real migrations on a throwaway
database (see conftest.py)."""

import uuid
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from .conftest import alembic, run_alembic

BACKEND = Path(__file__).resolve().parents[2]
BEFORE_UUID = "b2d4f6h8j102"  # users.id is BIGINT with a sequence
UUID_MIGRATION = "c3e5g7i9k103"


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


async def insert_uuid_users(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO roles (name) VALUES ('customer') ON CONFLICT DO NOTHING")
        )
        for name in ("an", "binh"):
            await conn.execute(
                text("INSERT INTO users (id, username, password) VALUES (:id, :u, 'x')"),
                {"id": str(uuid.uuid4()), "u": name},
            )
        await conn.execute(
            text("INSERT INTO user_roles (user_id, role_name) SELECT id, 'customer' FROM users")
        )


async def test_downgrade_refuses_while_users_have_uuid_ids(scratch_url, scratch):
    """UUIDs have no integer form, so renumbering them would silently change every user id
    (issue #131). The downgrade stops and leaves the data as it was."""
    alembic(scratch_url, "upgrade", "head")
    await insert_uuid_users(scratch)
    async with scratch.connect() as conn:
        before = sorted(r[0] for r in await conn.execute(text("SELECT id FROM users")))

    done = run_alembic(scratch_url, "downgrade", BEFORE_UUID)

    assert done.returncode != 0
    assert "UUID" in done.stderr
    async with scratch.connect() as conn:
        assert sorted(r[0] for r in await conn.execute(text("SELECT id FROM users"))) == before
        assert await conn.scalar(text("SELECT count(*) FROM user_roles")) == 2


async def test_downgrade_works_on_a_database_without_users(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")

    alembic(scratch_url, "downgrade", BEFORE_UUID)

    async with scratch.begin() as conn:
        kind = await conn.scalar(
            text(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_name = 'users' AND column_name = 'id'"
            )
        )
        assert kind == "bigint"
        new_id = await conn.scalar(
            text("INSERT INTO users (username, password_hash) VALUES ('chi', 'x') RETURNING id")
        )
        assert new_id == 1


def test_there_is_a_single_alembic_head():
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1
