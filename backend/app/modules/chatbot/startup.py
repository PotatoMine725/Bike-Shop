import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

log = logging.getLogger(__name__)

_DIMENSIONS_SQL = text(
    "SELECT atttypmod FROM pg_attribute "
    "WHERE attrelid = to_regclass('kb_chunks') AND attname = 'embedding' AND NOT attisdropped"
)


async def assert_embedding_dimensions(engine: AsyncEngine, expected: int) -> None:
    """CHAT-031: the `kb_chunks.embedding` column size must equal EMBED_DIMENSIONS, otherwise
    every insert or search fails later. Skipped while the table does not exist yet."""
    async with engine.connect() as conn:
        actual = (await conn.execute(_DIMENSIONS_SQL)).scalar_one_or_none()
    if actual is None:
        log.warning("kb_chunks not found: skipping embedding dimension check (run migrations)")
        return
    if actual != expected:
        raise RuntimeError(
            f"EMBED_DIMENSIONS={expected} but kb_chunks.embedding is vector({actual}). "
            "Change EMBED_DIMENSIONS or migrate the column (and reindex)."
        )
