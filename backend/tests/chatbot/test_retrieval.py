import pytest
from sqlalchemy import update

from app.modules.catalog.models import Brand, Category, Product
from app.modules.chatbot import retrieval
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.models import KbChunk, KbDocument
from app.modules.chatbot.retrieval import (
    clear_contact_cache,
    hybrid_search,
    load_contact_block,
    rrf_merge,
)

EMB = FakeProvider()
KW = dict(top_k=8, context_chunks=5, min_sim=0.30, embed_timeout=2.0)


async def add_doc(
    session, source_id: str, title: str, text: str, *, source_type="faq", active=True
) -> KbChunk:
    doc = KbDocument(
        source_type=source_type,
        source_id=source_id,
        title=title,
        content=text,
        content_hash="h",
        is_active=active,
    )
    session.add(doc)
    await session.flush()
    chunk = KbChunk(
        document_id=doc.id, chunk_index=0, content=text, embedding=(await EMB.embed([text]))[0]
    )
    session.add(chunk)
    await session.flush()
    return chunk


@pytest.fixture(autouse=True)
def _fresh_cache():
    clear_contact_cache()
    yield
    clear_contact_cache()


def test_rrf_ranks_items_present_in_both_branches_first():
    assert rrf_merge([1, 2, 3], [3, 4, 1]) == [1, 3, 2, 4]


def test_rrf_handles_empty_branches():
    assert rrf_merge([], []) == []
    assert rrf_merge([5, 6], []) == [5, 6]


async def test_accented_query_matches_unaccented_chunk_and_reverse(db_session):
    await add_doc(db_session, "a", "Bảo hành", "Bảo hành khung xe 5 năm")
    await add_doc(db_session, "b", "Giao hang", "Giao hang trong 2 ngay")
    for q, title in (("bao hanh khung", "Bảo hành"), ("giao hàng", "Giao hang")):
        out = await hybrid_search(
            db_session, EMB, q, previous_user_text=None, **{**KW, "min_sim": 0.99}
        )
        assert [c.title for c in out] == [title], q  # text branch only: vectors are random


async def test_inactive_document_excluded_from_both_branches(db_session):
    chunk = await add_doc(db_session, "off", "Tắt", "Chính sách bảo hành khung", active=False)
    out = await hybrid_search(
        db_session, EMB, chunk.content, previous_user_text=None, **{**KW, "min_sim": 0.0}
    )
    assert out == []  # exact same text: would hit both branches if it were active


async def test_low_similarity_vector_hits_dropped(db_session):
    await add_doc(db_session, "a", "A", "nội dung hoàn toàn khác về săm lốp")
    out = await hybrid_search(
        db_session, EMB, "xyzzy qwerty", previous_user_text=None, **{**KW, "min_sim": 0.30}
    )
    assert out == []
    out = await hybrid_search(
        db_session, EMB, "xyzzy qwerty", previous_user_text=None, **{**KW, "min_sim": -1.0}
    )
    assert len(out) == 1  # same hit comes back once the floor is lowered


async def test_exact_text_hits_vector_branch_and_scores_both_branches(db_session):
    chunk = await add_doc(db_session, "a", "Bảo hành", "bảo hành khung xe năm năm")
    out = await hybrid_search(
        db_session, EMB, "bảo hành khung xe năm năm", previous_user_text=None, **KW
    )
    assert [c.id for c in out] == [chunk.id]
    assert out[0].source_type == "faq" and out[0].score == pytest.approx(2 / 61)


async def test_short_query_combined_with_previous_user_text(db_session):
    await add_doc(db_session, "a", "Xe road", "Xe road Aerion khung carbon nhẹ")
    short = await hybrid_search(
        db_session, EMB, "carbon", previous_user_text="Aerion road", **{**KW, "min_sim": 0.99}
    )
    assert [c.title for c in short] == ["Xe road"]
    long_q = "xe road Aerion cho người mới đi"  # 7 words: previous text must not be added
    out = await hybrid_search(
        db_session, EMB, long_q, previous_user_text="khung carbon", **{**KW, "min_sim": 0.99}
    )
    assert out == []  # AND semantics: "người mới đi" is absent from the chunk


async def test_context_chunks_limits_result(db_session):
    for i in range(4):
        await add_doc(db_session, f"d{i}", f"T{i}", f"xe đạp mẫu số {i}")
    out = await hybrid_search(
        db_session,
        EMB,
        "xe đạp",
        previous_user_text=None,
        **{**KW, "context_chunks": 2, "min_sim": 0.99},
    )
    assert len(out) == 2


async def test_embed_failure_returns_empty_list(db_session, caplog):
    class Broken(FakeProvider):
        async def embed(self, texts):
            raise RuntimeError("provider down")

    await add_doc(db_session, "a", "A", "bảo hành")
    out = await hybrid_search(db_session, Broken(), "bảo hành", previous_user_text=None, **KW)
    assert out == [] and "embedding" in caplog.text.lower()


async def test_embed_timeout_returns_empty_list(db_session):
    import asyncio

    class Slow(FakeProvider):
        async def embed(self, texts):
            await asyncio.sleep(1)
            return await super().embed(texts)

    out = await hybrid_search(
        db_session, Slow(), "bảo hành", previous_user_text=None, **{**KW, "embed_timeout": 0.05}
    )
    assert out == []


async def test_contact_block_loaded_without_search_and_cached(db_session):
    await add_doc(db_session, "lien-he", "Liên hệ", "Hotline: 1900 000 000", source_type="policy")
    assert await load_contact_block(db_session) == "Hotline: 1900 000 000"
    await db_session.execute(update(KbDocument).values(content="Hotline: đổi"))
    assert await load_contact_block(db_session) == "Hotline: 1900 000 000"  # cached
    clear_contact_cache()
    assert await load_contact_block(db_session) == "Hotline: đổi"


async def test_contact_cache_expires_after_60_seconds(db_session, monkeypatch):
    await add_doc(db_session, "lien-he", "Liên hệ", "Hotline: A", source_type="policy")
    now = [1000.0]
    monkeypatch.setattr(retrieval.time, "monotonic", lambda: now[0])
    assert await load_contact_block(db_session) == "Hotline: A"
    await db_session.execute(update(KbDocument).values(content="Hotline: B"))
    now[0] += 59
    assert await load_contact_block(db_session) == "Hotline: A"
    now[0] += 2
    assert await load_contact_block(db_session) == "Hotline: B"


async def test_contact_block_none_when_policy_inactive(db_session):
    await add_doc(db_session, "lien-he", "Liên hệ", "Hotline", source_type="policy", active=False)
    assert await load_contact_block(db_session) is None


# --- CHAT-043: a hidden product is excluded even when its reindex lags -----------------------


async def add_product_doc(db_session, slug: str, *, active: bool | None, text: str):
    """A product KB document. `active=None` leaves the `products` row out entirely (deleted)."""
    source_id = "424242"  # a product id nobody has
    if active is not None:
        category = Category(name="Cat", slug=f"cat-{slug}")
        brand = Brand(name="Brand", slug=f"brand-{slug}")
        db_session.add_all([category, brand])
        await db_session.flush()
        product = Product(
            category_id=category.id,
            brand_id=brand.id,
            name=slug,
            slug=slug,
            type="bike",
            min_price=1,
            is_active=active,
        )
        db_session.add(product)
        await db_session.flush()
        source_id = str(product.id)
    return await add_doc(db_session, source_id, slug, text, source_type="product")


@pytest.mark.parametrize(
    ("text", "min_sim", "branch"),
    [
        ("Khung carbon siêu nhẹ", 1.5, "text"),  # no vector hit can reach 1.5
        ("?!? ***", 0.0, "vector"),  # the text query is empty, only the vector matches
    ],
)
async def test_hidden_product_chunk_excluded_even_if_reindex_lagging(
    db_session, text, min_sim, branch
):
    shown = await add_product_doc(db_session, "shown", active=True, text=text)
    hidden = await add_product_doc(db_session, "hidden", active=False, text=text)
    deleted = await add_product_doc(db_session, "gone", active=None, text=text)
    out = await hybrid_search(
        db_session, EMB, text, previous_user_text=None, **{**KW, "min_sim": min_sim}
    )
    ids = {c.id for c in out}
    assert shown.id in ids, branch  # the branch under test does find the visible product
    assert hidden.id not in ids and deleted.id not in ids


async def test_non_product_documents_do_not_need_a_product_row(db_session):
    faq = await add_doc(db_session, "123", "Hỏi đáp", "Khung carbon siêu nhẹ", source_type="faq")
    out = await hybrid_search(
        db_session, EMB, faq.content, previous_user_text=None, **{**KW, "min_sim": 0.0}
    )
    assert [c.id for c in out] == [faq.id]
