"""Seeding of the `admin` and `customer` roles (issue #137)."""

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from .conftest import alembic

PREVIOUS = "d7f9b1c3e215"  # the revision the seed migration follows


async def insert_user(engine: AsyncEngine, username: str) -> str:
    user_id = str(uuid.uuid4())
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO users (id, username, password) VALUES (:id, :u, 'x')"),
            {"id": user_id, "u": username},
        )
    return user_id


async def grant(engine: AsyncEngine, user_id: str, role_name: str) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO user_roles (user_id, role_name) VALUES (:id, :role)"),
            {"id": user_id, "role": role_name},
        )


async def rows(engine: AsyncEngine, sql: str) -> set[tuple]:
    async with engine.connect() as conn:
        return {tuple(r) for r in await conn.execute(text(sql))}


async def user_roles(engine: AsyncEngine) -> set[tuple]:
    return await rows(
        engine,
        "SELECT u.username, r.role_name FROM users u JOIN user_roles r ON r.user_id = u.id",
    )


async def test_new_database_has_both_roles(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")

    assert await rows(scratch, "SELECT name FROM roles") == {("admin",), ("customer",)}


async def test_existing_users_and_roles_are_kept(scratch_url, scratch):
    alembic(scratch_url, "upgrade", PREVIOUS)
    async with scratch.begin() as conn:
        await conn.execute(text("INSERT INTO roles (name, description) VALUES ('admin', 'cũ')"))
    await insert_user(scratch, "an")
    await grant(scratch, await insert_user(scratch, "binh"), "admin")

    alembic(scratch_url, "upgrade", "head")

    assert await user_roles(scratch) == {("an", "customer"), ("binh", "admin")}
    assert await rows(scratch, "SELECT description FROM roles WHERE name = 'admin'") == {("cũ",)}


async def test_downgrade_keeps_roles_and_can_upgrade_again(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")
    await grant(scratch, await insert_user(scratch, "chu"), "admin")

    alembic(scratch_url, "downgrade", PREVIOUS)
    alembic(scratch_url, "upgrade", "head")

    assert await user_roles(scratch) == {("chu", "admin")}
    assert await rows(scratch, "SELECT name FROM roles") == {("admin",), ("customer",)}
