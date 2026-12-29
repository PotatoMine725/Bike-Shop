"""chat_sessions.user_id and kb_documents.updated_by: BIGINT -> VARCHAR(255) (issue #44), so
they can hold the UUID strings that users.id now uses."""

import uuid

from sqlalchemy import text

from .conftest import alembic, run_alembic

BEFORE = "f7i9k1m3p107"
BEFORE_UUID = "b2d4f6h8j102"  # users.id is still BIGINT, chat ids hold numbers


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

    alembic(
        scratch_url, "upgrade", "g8j0l2n4q108"
    )  # the revision under test; later ones add the FK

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


async def test_upgrade_points_old_chat_owners_at_the_new_user_uuids(scratch_url, scratch):
    """Issue #131: the UUID migration renumbers users, so sessions and KB edits that referred
    to the old integer id must follow the user to the new id."""
    alembic(scratch_url, "upgrade", BEFORE_UUID)
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO users (username, password_hash) VALUES ('an', 'x'), ('binh', 'y')")
        )
        ids = {r[0]: r[1] for r in await conn.execute(text("SELECT username, id FROM users"))}
    owned, orphan = uuid.uuid4(), uuid.uuid4()
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :an), (:b, 999)"),
            {"a": owned, "b": orphan, "an": ids["an"]},
        )
        await conn.execute(
            text(
                "INSERT INTO kb_documents (source_type, source_id, title, content, content_hash,"
                " updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
            ),
            {"u": ids["binh"]},
        )

    alembic(scratch_url, "upgrade", "head")

    async with scratch.connect() as conn:
        users = {r[0]: r[1] for r in await conn.execute(text("SELECT username, id FROM users"))}
        editor = await conn.scalar(text("SELECT updated_by FROM kb_documents"))
        leftover = await conn.scalar(text("SELECT to_regclass('users_id_migration_map')"))
    assert await owner_of(scratch, owned) == users["an"]
    assert editor == users["binh"]
    assert await owner_of(scratch, orphan) == "999"  # no such user: left as it was
    assert leftover is None


async def test_downgrade_keeps_numeric_ids(scratch_url, scratch):
    alembic(scratch_url, "upgrade", BEFORE)
    owned, _ = await seed(scratch, legacy_user=12)
    alembic(scratch_url, "upgrade", "g8j0l2n4q108")

    alembic(scratch_url, "downgrade", BEFORE)

    assert await owner_of(scratch, owned) == "12"


async def test_downgrade_refuses_while_a_chat_owner_is_a_uuid(scratch_url, scratch):
    """Clearing the UUID owners would turn signed-in chats into guest chats for good
    (issue #131), so the downgrade stops and changes nothing."""
    alembic(scratch_url, "upgrade", "g8j0l2n4q108")
    uuid_owner = str(uuid.uuid4())
    session = uuid.uuid4()
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :u)"),
            {"a": session, "u": uuid_owner},
        )

    done = run_alembic(scratch_url, "downgrade", BEFORE)

    assert done.returncode != 0
    assert "UUID" in done.stderr
    assert await owner_of(scratch, session) == uuid_owner


async def test_downgrade_refuses_while_a_kb_editor_is_a_uuid(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "g8j0l2n4q108")
    uuid_editor = str(uuid.uuid4())
    async with scratch.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO kb_documents (source_type, source_id, title, content, content_hash,"
                " updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
            ),
            {"u": uuid_editor},
        )

    done = run_alembic(scratch_url, "downgrade", BEFORE)

    assert done.returncode != 0
    async with scratch.connect() as conn:
        assert await conn.scalar(text("SELECT updated_by FROM kb_documents")) == uuid_editor
