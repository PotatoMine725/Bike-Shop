import uuid

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.modules.chatbot.models import ChatMessage, ChatSession, KbChunk, KbDocument

from .conftest import alembic


def doc(source_id: str = "bao-hanh", source_type: str = "policy") -> KbDocument:
    return KbDocument(
        source_type=source_type,
        source_id=source_id,
        title="Bảo hành",
        content="Bảo hành khung xe 5 năm",
        content_hash="h",
    )


def test_upgrade_downgrade_roundtrip(migrated_db):
    alembic("downgrade", "base")
    alembic("upgrade", "head")


async def test_unique_source_constraint(db_session):
    db_session.add(doc())
    await db_session.flush()
    db_session.add(doc())
    with pytest.raises(IntegrityError):
        await db_session.flush()


async def test_idempotency_key_unique_per_session_but_null_allowed_many(db_session):
    s1, s2 = ChatSession(id=uuid.uuid4()), ChatSession(id=uuid.uuid4())
    db_session.add_all([s1, s2])
    await db_session.flush()
    key = uuid.uuid4()

    def msg(session: ChatSession, k: uuid.UUID | None) -> ChatMessage:
        return ChatMessage(session_id=session.id, role="user", content="x", idempotency_key=k)

    db_session.add_all([msg(s1, None), msg(s1, None), msg(s1, key), msg(s2, key)])
    await db_session.flush()  # same key in another session, many NULLs: fine
    db_session.add(msg(s1, key))
    with pytest.raises(IntegrityError):
        await db_session.flush()


async def test_tsv_matches_unaccented_query(db_session):
    d = doc()
    db_session.add(d)
    await db_session.flush()
    db_session.add(KbChunk(document_id=d.id, chunk_index=0, content="Bảo hành khung xe 5 năm"))
    await db_session.flush()
    for q in ("bao hanh", "bảo hành"):
        hit = await db_session.scalar(
            text(
                "SELECT count(*) FROM kb_chunks "
                "WHERE tsv @@ websearch_to_tsquery('simple', immutable_unaccent(lower(:q)))"
            ),
            {"q": q},
        )
        assert hit == 1, q


async def test_chunk_cascade_delete(db_session):
    d = doc()
    db_session.add(d)
    await db_session.flush()
    db_session.add(KbChunk(document_id=d.id, chunk_index=0, content="a", embedding=[0.1] * 1024))
    await db_session.flush()
    await db_session.execute(text("DELETE FROM kb_documents WHERE id = :i"), {"i": d.id})
    assert await db_session.scalar(select(KbChunk.id)) is None


async def test_embedding_column_is_1024_dims(db_session):
    typmod = await db_session.scalar(
        text(
            "SELECT atttypmod FROM pg_attribute "
            "WHERE attrelid = 'kb_chunks'::regclass AND attname = 'embedding'"
        )
    )
    assert typmod == 1024
