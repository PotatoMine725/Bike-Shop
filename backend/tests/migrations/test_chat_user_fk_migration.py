"""Plan Task 24: chat_sessions.user_id and kb_documents.updated_by get a foreign key to
users.id. Rows written before it (owners with no user, left as they were by g8j0l2n4q108) stay;
new writes must name a real user."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .conftest import alembic, run_alembic

BEFORE = "c42da016ba6a"
FK_NAMES = ("fk_chat_sessions_user_id_users", "fk_kb_documents_updated_by_users")


async def make_user(engine) -> str:
    user_id = str(uuid.uuid4())
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO users (id, username, password) VALUES (:i, :u, 'x')"),
            {"i": user_id, "u": f"u{user_id[:8]}"},
        )
    return user_id


async def constraints(engine) -> set[str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT conname FROM pg_constraint WHERE contype = 'f' AND conname = ANY(:n)"),
            {"n": list(FK_NAMES)},
        )
        return {r[0] for r in rows}


async def test_upgrade_adds_both_foreign_keys_and_keeps_old_orphans(scratch_url, scratch):
    alembic(scratch_url, "upgrade", BEFORE)
    orphan = uuid.uuid4()
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, '999')"), {"a": orphan}
        )

    alembic(scratch_url, "upgrade", "head")

    assert await constraints(scratch) == set(FK_NAMES)
    async with scratch.connect() as conn:
        left = await conn.scalar(
            text("SELECT user_id FROM chat_sessions WHERE id = :i"), {"i": orphan}
        )
    assert left == "999"


async def test_new_rows_must_name_a_real_user(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")
    user = await make_user(scratch)
    async with scratch.begin() as conn:  # a real user is fine, and so is a guest
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :u), (:b, NULL)"),
            {"a": uuid.uuid4(), "b": uuid.uuid4(), "u": user},
        )
    with pytest.raises(IntegrityError):
        async with scratch.begin() as conn:
            await conn.execute(
                text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :u)"),
                {"a": uuid.uuid4(), "u": str(uuid.uuid4())},
            )
    with pytest.raises(IntegrityError):
        async with scratch.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO kb_documents (source_type, source_id, title, content, "
                    "content_hash, updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
                ),
                {"u": str(uuid.uuid4())},
            )


async def test_deleting_a_user_deletes_their_chats_and_keeps_kb_edits(scratch_url, scratch):
    """A chat of a deleted user must not turn into a guest chat that anyone with its id can
    read; a KB document outlives its editor."""
    alembic(scratch_url, "upgrade", "head")
    user = await make_user(scratch)
    session = uuid.uuid4()
    async with scratch.begin() as conn:
        await conn.execute(
            text("INSERT INTO chat_sessions (id, user_id) VALUES (:a, :u)"),
            {"a": session, "u": user},
        )
        await conn.execute(
            text(
                "INSERT INTO kb_documents (source_type, source_id, title, content, "
                "content_hash, updated_by) VALUES ('faq', 'x', 't', 'c', 'h', :u)"
            ),
            {"u": user},
        )

    async with scratch.begin() as conn:
        await conn.execute(text("DELETE FROM users WHERE id = :u"), {"u": user})

    async with scratch.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM chat_sessions")) == 0
        assert await conn.scalar(text("SELECT updated_by FROM kb_documents")) is None


async def test_downgrade_drops_both_foreign_keys(scratch_url, scratch):
    alembic(scratch_url, "upgrade", "head")

    done = run_alembic(scratch_url, "downgrade", BEFORE)

    assert done.returncode == 0, done.stderr
    assert await constraints(scratch) == set()
