"""Hybrid retrieval (spec section 7): vector + full-text branches merged by RRF."""

import asyncio
import logging
import time

from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .llm.base import LLMProvider

log = logging.getLogger(__name__)

RRF_K = 60
CONTACT_TTL_S = 60
SHORT_QUERY_WORDS = 5

_VECTOR_SQL = text(
    """
    SELECT c.id, 1 - (c.embedding <=> CAST(:v AS vector)) AS sim
    FROM kb_chunks c JOIN kb_documents d ON d.id = c.document_id
    WHERE d.is_active AND c.embedding IS NOT NULL
      AND (d.source_type <> 'product' OR EXISTS (
            SELECT 1 FROM products p WHERE p.id::text = d.source_id AND p.is_active))
    ORDER BY c.embedding <=> CAST(:v AS vector), c.id
    LIMIT :k
    """
)
_TEXT_SQL = text(
    """
    SELECT c.id
    FROM kb_chunks c JOIN kb_documents d ON d.id = c.document_id
    WHERE d.is_active
      AND (d.source_type <> 'product' OR EXISTS (
            SELECT 1 FROM products p WHERE p.id::text = d.source_id AND p.is_active))
      AND c.tsv @@ websearch_to_tsquery('simple', immutable_unaccent(lower(:q)))
    ORDER BY ts_rank(c.tsv, websearch_to_tsquery('simple', immutable_unaccent(lower(:q)))) DESC,
             c.id
    LIMIT :k
    """
)
_LOAD_SQL = text(
    """
    SELECT c.id, d.title, c.content, d.source_type
    FROM kb_chunks c JOIN kb_documents d ON d.id = c.document_id
    WHERE c.id = ANY(:ids)
    """
)
_CONTACT_SQL = text(
    "SELECT content FROM kb_documents "
    "WHERE source_type = 'policy' AND source_id = 'lien-he' AND is_active"
)


class Chunk(BaseModel):
    id: int
    title: str
    content: str
    source_type: str
    score: float


def rrf_merge(vector_ids: list[int], text_ids: list[int], *, k: int = RRF_K) -> list[int]:
    """Reciprocal rank fusion. Ties keep first-seen order (vector branch first)."""
    return [i for i, _ in _rrf_scores(vector_ids, text_ids, k)]


def _rrf_scores(vector_ids: list[int], text_ids: list[int], k: int) -> list[tuple[int, float]]:
    scores: dict[int, float] = {}
    for ids in (vector_ids, text_ids):
        for rank, chunk_id in enumerate(ids, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda item: -item[1])  # sort is stable


def _vector_literal(vector: list[float]) -> str:
    return "[" + ",".join(f"{x:.7g}" for x in vector) + "]"


async def hybrid_search(
    session: AsyncSession,
    embedder: LLMProvider,
    query: str,
    *,
    previous_user_text: str | None,
    top_k: int,
    context_chunks: int,
    min_sim: float,
    embed_timeout: float,
) -> list[Chunk]:
    """CHAT-051..054. Embedding failure or timeout returns [] (the bot then answers with
    tools only); there is no fallback to another embedding model."""
    if previous_user_text and len(query.split()) < SHORT_QUERY_WORDS:
        query = f"{previous_user_text} {query}"
    try:
        vector = (await asyncio.wait_for(embedder.embed([query]), embed_timeout))[0]
    except Exception as exc:
        log.warning("Retrieval skipped, embedding failed: %r", exc)
        return []

    vector_rows = (
        await session.execute(_VECTOR_SQL, {"v": _vector_literal(vector), "k": top_k})
    ).all()
    vector_ids = [row.id for row in vector_rows if row.sim >= min_sim]
    text_ids = [row.id for row in (await session.execute(_TEXT_SQL, {"q": query, "k": top_k}))]

    ranked = _rrf_scores(vector_ids, text_ids, RRF_K)[:context_chunks]
    if not ranked:
        return []
    rows = {
        row.id: row for row in await session.execute(_LOAD_SQL, {"ids": [i for i, _ in ranked]})
    }
    return [
        Chunk(
            id=i,
            title=rows[i].title,
            content=rows[i].content,
            source_type=rows[i].source_type,
            score=score,
        )
        for i, score in ranked
    ]


_contact_cache: tuple[float, str | None] | None = None


def clear_contact_cache() -> None:
    global _contact_cache
    _contact_cache = None


async def load_contact_block(session: AsyncSession) -> str | None:
    """CHAT-055: shop contact info, read straight from the `lien-he` policy (never through
    retrieval), cached in-process for 60 seconds. None when the policy is switched off."""
    global _contact_cache
    now = time.monotonic()
    if _contact_cache is not None and now - _contact_cache[0] < CONTACT_TTL_S:
        return _contact_cache[1]
    content = (await session.execute(_CONTACT_SQL)).scalar_one_or_none()
    _contact_cache = (now, content)
    return content
