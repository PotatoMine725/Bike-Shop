import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.modules.chatbot.startup import assert_embedding_dimensions


def test_defaults_match_spec():
    s = Settings(_env_file=None)
    assert s.chat_max_input_chars == 500
    assert s.chat_history_messages == 8
    assert s.chat_max_output_tokens == 600
    assert s.chat_max_tool_rounds == 3
    assert s.chat_rate_per_min == 20
    assert s.chat_rate_per_hour == 60
    assert s.chat_sessions_per_hour == 10
    assert s.chat_embed_timeout_s == 10
    assert s.chat_turn_timeout_s == 90
    assert s.rag_top_k == 8
    assert s.rag_context_chunks == 5
    assert s.rag_min_sim == 0.30


async def test_dimension_match_passes(engine):
    await assert_embedding_dimensions(engine, 1024)


async def test_dimension_mismatch_raises(engine):
    with pytest.raises(RuntimeError) as err:
        await assert_embedding_dimensions(engine, 768)
    assert "1024" in str(err.value) and "768" in str(err.value)


async def test_missing_table_is_skipped(engine):
    async with engine.begin() as conn:
        await conn.execute(text("ALTER TABLE kb_chunks RENAME TO kb_chunks_tmp"))
    try:
        await assert_embedding_dimensions(engine, 768)  # app must still boot before migrate
    finally:
        async with engine.begin() as conn:
            await conn.execute(text("ALTER TABLE kb_chunks_tmp RENAME TO kb_chunks"))
