"""Knowledge-base indexing (CHAT-043..046): text -> chunks -> embeddings -> `kb_chunks`."""

import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .chunker import ProductIndexView, build_product_text, chunk_document, document_hash
from .llm.base import LLMProvider
from .models import KbChunk, KbDocument
from .services import ProductIndexSource

log = logging.getLogger(__name__)

SessionFactory = Callable[[], AsyncSession] | async_sessionmaker[AsyncSession]
Outcome = Literal["skipped", "indexed", "deleted", "discarded"]
TASK_NAME = "chatbot.reindex_document"


def enqueue_reindex(source_type: str, source_id: str | int) -> None:
    """Fire-and-forget. A lost job is repaired by `reconcile_kb`, so a broker outage must
    never fail the caller's request (CHAT-045)."""
    try:
        from app.workers.celery_app import celery_app

        celery_app.send_task(TASK_NAME, args=[source_type, str(source_id)])
    except Exception:
        log.exception("Could not enqueue reindex for %s:%s", source_type, source_id)


def _chunk_metadata(source_type: str, view: ProductIndexView | None) -> dict:
    if source_type == "product" and view is not None:
        return {"product_id": view.id, "category": view.category_slug, "brand": view.brand_slug}
    return {}


async def _lock(session: AsyncSession, source_type: str, source_id: str) -> None:
    """Serialises writers of one document until the transaction ends."""
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"{source_type}:{source_id}"}
    )


async def _get_doc(session: AsyncSession, source_type: str, source_id: str) -> KbDocument | None:
    return await session.scalar(
        select(KbDocument).where(
            KbDocument.source_type == source_type, KbDocument.source_id == source_id
        )
    )


async def _current_text(
    session: AsyncSession, source: ProductIndexSource, source_type: str, source_id: str
) -> tuple[str, str, ProductIndexView | None] | None:
    """(title, content, product view) as the index should see it now, or None when the
    document must not be indexed (hidden product, missing or inactive document)."""
    if source_type == "product":
        view = await source.get_for_index(int(source_id))
        return None if view is None else (view.name, build_product_text(view), view)
    doc = await _get_doc(session, source_type, source_id)
    if doc is None or not doc.is_active:
        return None
    return doc.title, doc.content, None


async def _delete_index(
    session: AsyncSession, source_type: str, source_id: str, doc: KbDocument | None
) -> None:
    """Product documents are removed with their chunks; admin documents keep the row."""
    if doc is None:
        return
    if source_type == "product":
        await session.delete(doc)
    else:
        await session.execute(delete(KbChunk).where(KbChunk.document_id == doc.id))
        doc.indexed_hash = doc.indexed_at = doc.embed_model = None


async def reindex_document(
    session_factory: SessionFactory,
    embedder: LLMProvider,
    source: ProductIndexSource,
    source_type: str,
    source_id: str,
    *,
    embed_model: str,
) -> Outcome:
    source_id = str(source_id)
    async with session_factory() as session:
        current = await _current_text(session, source, source_type, source_id)
        doc = await _get_doc(session, source_type, source_id)
        if current is None:
            if doc is None:
                return "skipped"
            await _lock(session, source_type, source_id)
            await session.refresh(doc)
            await _delete_index(session, source_type, source_id, doc)
            await session.commit()
            return "deleted"
        title, content, view = current
        digest = document_hash(title, content)
        if doc and doc.indexed_hash == digest and doc.embed_model == embed_model:
            return "skipped"

    chunks = chunk_document(source_type, title, content)
    # The network call stays outside any transaction: no connection is held while waiting.
    vectors = await embedder.embed(chunks)

    async with session_factory() as session, session.begin():
        await _lock(session, source_type, source_id)
        # Rebuild under the lock: if the source moved while we embedded, these vectors
        # belong to old text and must not be written.
        again = await _current_text(session, source, source_type, source_id)
        if again is None or document_hash(again[0], again[1]) != digest:
            return "discarded"
        if source_type == "product":
            doc_id = await session.scalar(
                insert(KbDocument)
                .values(
                    source_type=source_type,
                    source_id=source_id,
                    title=title,
                    content=content,
                    content_hash=digest,
                    is_active=True,
                )
                .on_conflict_do_update(
                    index_elements=["source_type", "source_id"],
                    set_={"title": title, "content": content, "content_hash": digest},
                )
                .returning(KbDocument.id)
            )
            doc = await session.get(KbDocument, doc_id)
        else:
            doc = await _get_doc(session, source_type, source_id)
        await session.execute(delete(KbChunk).where(KbChunk.document_id == doc.id))
        meta = _chunk_metadata(source_type, view)
        session.add_all(
            KbChunk(
                document_id=doc.id,
                chunk_index=i,
                content=chunk,
                embedding=vector,
                metadata_=meta,
            )
            for i, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True))
        )
        doc.indexed_hash = digest
        doc.indexed_at = datetime.now(UTC)
        doc.embed_model = embed_model
    return "indexed"


async def find_stale_documents(
    session_factory: SessionFactory,
    source: ProductIndexSource,
    *,
    embed_model: str,
    limit: int = 200,
) -> list[tuple[str, str]]:
    """CHAT-056: documents whose index is behind. Cheap queries only, no embedding."""
    async with session_factory() as session:
        rows = (
            await session.execute(
                select(
                    KbDocument.source_type,
                    KbDocument.source_id,
                    KbDocument.is_active,
                    KbDocument.content_hash,
                    KbDocument.indexed_hash,
                    KbDocument.embed_model,
                    KbDocument.indexed_at,
                ).order_by(KbDocument.id)
            )
        ).all()

    stale: list[tuple[str, str]] = []
    product_docs: dict[str, datetime | None] = {}
    for stype, sid, active, chash, ihash, model, indexed_at in rows:
        if stype == "product":
            product_docs[sid] = indexed_at
        elif active:
            if ihash != chash or model != embed_model:
                stale.append((stype, sid))
        elif ihash is not None:  # switched off but chunks still searchable
            stale.append((stype, sid))

    active_ids = set(await source.list_active_ids())
    updated = dict(await source.list_changed_since(None))
    for pid in sorted(active_ids):
        indexed_at = product_docs.get(str(pid), None)
        if str(pid) not in product_docs or indexed_at is None:
            stale.append(("product", str(pid)))
        elif updated.get(pid, indexed_at) > indexed_at:
            stale.append(("product", str(pid)))
    stale += [("product", sid) for sid in product_docs if int(sid) not in active_ids]
    return stale[:limit]


async def reconcile_kb(
    session_factory: SessionFactory,
    source: ProductIndexSource,
    *,
    embed_model: str,
    enqueue: Callable[[str, str], None] = enqueue_reindex,
    limit: int = 200,
) -> int:
    found = await find_stale_documents(
        session_factory, source, embed_model=embed_model, limit=limit
    )
    for source_type, source_id in found:
        enqueue(source_type, source_id)
    return len(found)
