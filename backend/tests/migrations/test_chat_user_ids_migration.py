"""chat_sessions.user_id and kb_documents.updated_by: BIGINT -> VARCHAR(255) (issue #44), so
they can hold the UUID strings that users.id now uses."""

import uuid

from sqlalchemy import text

from .conftest import alembic

BEFORE = "f7i9k1m3p107"


async def seed(engine, legacy_user: int) -> tuple[uuid.UUID, uuid.UUID]:
    owned, guest = uuid.uuid4(), uuid.uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :u), (:b, NULL)"),
            {"a": owned, "b": guest, "u": legacy_user},
        )
        await conn.execute(
            text(
                "INSERT INTO kb_documents (source_type, source_id, title, content, content_hash,"
                " updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
            ),
            {"u": legacy_user},
        )
    return owned, guest


async def owner_of(engine, sid: uuid.UUID) -> str | None:
    async with engine.connect() as conn:
        return await conn.scalar(
            text("SELECT user_id::text FROM chat_sessions WHERE id = :i"), {"i": sid}
        )


async def test_upgrade_keeps_existing_owners_and_accepts_uuid_strings(scratch_url, scratch):
    alembic(scratch_url, "upgrade", BEFORE)
    owned, guest = await seed(scratch, legacy_user=12)

    alembic(scratch_url, "upgrade", "head")

    assert await owner_of(scratch, owned) == "12"
    assert await owner_of(scratch, guest) is None
    new_owner = str(uuid.uuid4())
    async with scratch.begin() as conn:
        await conn.execute(
            text("UPDATE chat_sessions SET user_id = :u WHERE id = :i"),
            {"u": new_owner, "i": guest},
        )
        await conn.execute(text("UPDATE kb_documents SET updated_by = :u"), {"u": new_owner})
    assert await owner_of(scratch, guest) == new_owner


async def test_downgrade_keeps_numeric_ids_and_clears_uuid_ones(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")
    uuid_owner = str(uuid.uuid4())
    numeric, other = uuid.uuid4(), uuid.uuid4()
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, '12'), (:b, :u)"),
            {"a": numeric, "b": other, "u": uuid_owner},
        )
        await conn.execute(
            text(
                "INSERT INTO kb_documents (source_type, source_id, title, content, content_hash,"
                " updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
            ),
            {"u": uuid_owner},
        )

    alembic(scratch_url, "downgrade", BEFORE)

    assert await owner_of(scratch, numeric) == "12"
    assert await owner_of(scratch, other) is None
    async with scratch.connect() as conn:
        assert await conn.scalar(text("SELECT updated_by FROM kb_documents")) is None
