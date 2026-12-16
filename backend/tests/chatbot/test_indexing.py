import pytest
from sqlalchemy import func, select

from app.modules.chatbot.chunker import ProductIndexView, build_product_text, document_hash
from app.modules.chatbot.indexing import enqueue_reindex, reindex_document
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.models import KbChunk, KbDocument

from .fakes import FakeProductSource

MODEL = "fake-embed-1"


def product(pid: int = 1, **kw) -> ProductIndexView:
    base = dict(
        id=pid,
        name=f"Xe số {pid}",
        type="road",
        category_name="Xe đua",
        category_slug="road",
        brand_name="Giant",
        brand_slug="giant",
        specs={"Khung": "Carbon"},
        description="Xe đua nhẹ.",
    )
    return ProductIndexView(**{**base, **kw})


class CountingEmbedder(FakeProvider):
    def __init__(self, on_embed=None) -> None:
        super().__init__()
        self.calls = 0
        self.on_embed = on_embed

    async def embed(self, texts):
        self.calls += 1
        if self.on_embed:
            self.on_embed()
        return await super().embed(texts)


async def run(factory, embedder, source, source_type="product", source_id="1"):
    return await reindex_document(
        factory, embedder, source, source_type, source_id, embed_model=MODEL
    )


async def get_doc(factory, source_type="product", source_id="1") -> KbDocument | None:
    async with factory() as s:
        return await s.scalar(
            select(KbDocument).where(
                KbDocument.source_type == source_type, KbDocument.source_id == source_id
            )
        )


async def count_chunks(factory) -> int:
    async with factory() as s:
        return await s.scalar(select(func.count()).select_from(KbChunk))


async def test_first_index_creates_chunks_and_sets_indexed_fields(session_factory):
    source = FakeProductSource([product()])
    assert await run(session_factory, CountingEmbedder(), source) == "indexed"
    doc = await get_doc(session_factory)
    assert doc.content == build_product_text(product())
    assert doc.indexed_hash == doc.content_hash == document_hash(doc.title, doc.content)
    assert doc.embed_model == MODEL and doc.indexed_at is not None and doc.is_active
    async with session_factory() as s:
        chunk = (await s.scalars(select(KbChunk))).one()
    assert chunk.chunk_index == 0 and len(chunk.embedding) == 1024
    assert chunk.metadata_ == {"product_id": 1, "category": "road", "brand": "giant"}


async def test_unchanged_hash_and_model_is_skipped_without_embed_call(session_factory):
    source, emb = FakeProductSource([product()]), CountingEmbedder()
    await run(session_factory, emb, source)
    assert await run(session_factory, emb, source) == "skipped"
    assert emb.calls == 1


async def test_model_change_forces_reindex_even_if_text_same(session_factory):
    source, emb = FakeProductSource([product()]), CountingEmbedder()
    await run(session_factory, emb, source)
    out = await reindex_document(
        session_factory, emb, source, "product", "1", embed_model="other-model"
    )
    assert out == "indexed" and emb.calls == 2
    assert (await get_doc(session_factory)).embed_model == "other-model"


async def test_changed_text_replaces_all_chunks(session_factory):
    source, emb = FakeProductSource([product()]), CountingEmbedder()
    await run(session_factory, emb, source)
    source.add(product(description="Mô tả mới hoàn toàn."))
    assert await run(session_factory, emb, source) == "indexed"
    async with session_factory() as s:
        contents = [c.content for c in await s.scalars(select(KbChunk))]
    assert len(contents) == 1 and "Mô tả mới" in contents[0]


async def test_hidden_product_deletes_document_and_chunks(session_factory):
    source = FakeProductSource([product()])
    await run(session_factory, CountingEmbedder(), source)
    source.hide(1)
    assert await run(session_factory, CountingEmbedder(), source) == "deleted"
    assert await get_doc(session_factory) is None
    assert await count_chunks(session_factory) == 0


async def test_embed_failure_keeps_old_chunks(session_factory):
    source = FakeProductSource([product()])
    await run(session_factory, CountingEmbedder(), source)
    source.add(product(description="Mô tả mới."))

    def boom():
        raise RuntimeError("provider down")

    with pytest.raises(RuntimeError):
        await run(session_factory, CountingEmbedder(on_embed=boom), source)
    async with session_factory() as s:
        contents = [c.content for c in await s.scalars(select(KbChunk))]
    assert len(contents) == 1 and "Xe đua nhẹ" in contents[0]


async def test_stale_job_is_discarded_when_text_changed_during_embed(session_factory):
    source = FakeProductSource([product()])
    emb = CountingEmbedder(on_embed=lambda: source.add(product(description="Đã đổi giữa chừng.")))
    assert await run(session_factory, emb, source) == "discarded"
    assert await count_chunks(session_factory) == 0


async def test_faq_is_indexed_from_db_and_inactive_is_cleared(session_factory):
    title, content = "Bảo hành bao lâu?", "5 năm."
    async with session_factory() as s:
        s.add(
            KbDocument(
                source_type="faq",
                source_id="bao-hanh",
                title=title,
                content=content,
                content_hash=document_hash(title, content),
            )
        )
        await s.commit()
    source = FakeProductSource()
    assert await run(session_factory, CountingEmbedder(), source, "faq", "bao-hanh") == "indexed"
    assert await count_chunks(session_factory) == 1
    async with session_factory() as s:
        doc = await s.scalar(select(KbDocument))
        doc.is_active = False
        await s.commit()
    assert await run(session_factory, CountingEmbedder(), source, "faq", "bao-hanh") == "deleted"
    assert await count_chunks(session_factory) == 0
    assert (await get_doc(session_factory, "faq", "bao-hanh")) is not None  # admin row stays


async def test_enqueue_reindex_swallows_broker_errors(monkeypatch):
    from app.workers import celery_app as mod

    def boom(*a, **kw):
        raise ConnectionError("broker down")

    monkeypatch.setattr(mod.celery_app, "send_task", boom)
    enqueue_reindex("product", 7)  # must not raise


def test_enqueue_reindex_sends_named_task(monkeypatch):
    from app.workers import celery_app as mod

    sent = []
    monkeypatch.setattr(mod.celery_app, "send_task", lambda *a, **kw: sent.append((a, kw)))
    enqueue_reindex("product", 7)
    assert sent == [(("chatbot.reindex_document",), {"args": ["product", "7"]})]
