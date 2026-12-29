from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.modules.chatbot.chunker import document_hash
from app.modules.chatbot.cli import reindex_all
from app.modules.chatbot.indexing import find_stale_documents, reconcile_kb, reindex_document
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.models import KbChunk, KbDocument

from .fakes import FakeProductSource
from .test_indexing import MODEL, product


async def index(factory, source, pid: int) -> None:
    await reindex_document(factory, FakeProvider(), source, "product", str(pid), embed_model=MODEL)


async def stale(factory, source, **kw):
    return await find_stale_documents(factory, source, embed_model=MODEL, **kw)


async def add_faq(factory, slug: str, *, indexed: bool = False, active: bool = True) -> None:
    title, content = f"Câu hỏi {slug}", "Trả lời."
    digest = document_hash(title, content)
    async with factory() as s:
        s.add(
            KbDocument(
                source_type="faq",
                source_id=slug,
                title=title,
                content=content,
                content_hash=digest,
                is_active=active,
                indexed_hash=digest if indexed else None,
                embed_model=MODEL if indexed else None,
            )
        )
        await s.commit()


async def test_reconcile_finds_hash_mismatch(session_factory):
    await add_faq(session_factory, "a", indexed=True)
    await add_faq(session_factory, "b")  # never indexed
    async with session_factory() as s:
        await s.execute(
            update(KbDocument)
            .where(KbDocument.source_id == "a")
            .values(content="Đã sửa", content_hash="new")
        )
        await s.commit()
    assert sorted(await stale(session_factory, FakeProductSource())) == [("faq", "a"), ("faq", "b")]


async def test_reconcile_finds_embed_model_change(session_factory):
    await add_faq(session_factory, "a", indexed=True)
    found = await find_stale_documents(
        session_factory, FakeProductSource(), embed_model="another-model"
    )
    assert found == [("faq", "a")]


async def test_inactive_unindexed_document_is_not_stale_but_inactive_with_chunks_is(
    session_factory,
):
    await add_faq(session_factory, "off", active=False)
    await add_faq(session_factory, "still-indexed", indexed=True, active=False)
    assert await stale(session_factory, FakeProductSource()) == [("faq", "still-indexed")]


async def test_reconcile_finds_product_changed_after_indexed_at(session_factory):
    source = FakeProductSource([product(1), product(2)])
    await index(session_factory, source, 1)
    await index(session_factory, source, 2)
    assert await stale(session_factory, source) == []
    source.add(product(2, description="Mô tả khác"), updated_at=datetime.now(UTC) + timedelta(1))
    assert await stale(session_factory, source) == [("product", "2")]


async def test_reconcile_finds_product_without_document(session_factory):
    assert await stale(session_factory, FakeProductSource([product(5)])) == [("product", "5")]


async def test_reconcile_finds_hidden_product_still_indexed(session_factory):
    source = FakeProductSource([product(1)])
    await index(session_factory, source, 1)
    source.hide(1)
    assert await stale(session_factory, source) == [("product", "1")]


async def test_hidden_product_never_indexed_is_not_stale(session_factory):
    source = FakeProductSource([product(1)])
    source.hide(1)
    assert await stale(session_factory, source) == []


async def test_reconcile_respects_limit_200(session_factory):
    source = FakeProductSource([product(i) for i in range(1, 251)])
    assert len(await stale(session_factory, source)) == 200
    assert len(await stale(session_factory, source, limit=7)) == 7


async def test_reconcile_kb_enqueues_and_returns_count(session_factory):
    await add_faq(session_factory, "a")
    sent: list[tuple[str, str]] = []
    n = await reconcile_kb(
        session_factory,
        FakeProductSource([product(3)]),
        embed_model=MODEL,
        enqueue=lambda t, i: sent.append((t, str(i))),
    )
    assert n == 2 and sorted(sent) == [("faq", "a"), ("product", "3")]


async def test_cli_reindex_all_processes_every_document(session_factory):
    await add_faq(session_factory, "a")
    await add_faq(session_factory, "b", indexed=True)  # up to date: skipped, still counted
    lines: list[str] = []
    counts = await reindex_all(
        session_factory,
        FakeProvider(),
        FakeProductSource([product(1), product(2)]),
        embed_model=MODEL,
        out=lines.append,
    )
    assert counts == {"indexed": 3, "skipped": 1}
    assert lines[0].startswith("1/4") and lines[-1].startswith("4/4")
    async with session_factory() as s:
        assert len((await s.scalars(select(KbChunk))).all()) == 3


def test_beat_schedule_runs_reconcile_every_15_minutes():
    from app.workers.celery_app import celery_app

    entry = celery_app.conf.beat_schedule["chatbot-reconcile-kb"]
    assert entry["task"] == "chatbot.reconcile_kb" and entry["schedule"] == 900
