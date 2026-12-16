import json
from pathlib import Path

from sqlalchemy import select

from app.modules.chatbot.chunker import chunk_document, document_hash
from app.modules.chatbot.cli import seed_kb
from app.modules.chatbot.models import KbDocument
from app.modules.chatbot.size_chart import (
    BANG_SIZE_SLUG,
    KB_DIR,
    SIZE_CHART_PATH,
    load_size_chart,
    render_size_guide,
)

CATALOG = Path(__file__).resolve().parents[2] / "seed" / "catalog.json"


async def docs_by_type(factory) -> dict[str, dict[str, KbDocument]]:
    async with factory() as s:
        rows = (await s.scalars(select(KbDocument))).all()
    out: dict[str, dict[str, KbDocument]] = {}
    for d in rows:
        out.setdefault(d.source_type, {})[d.source_id] = d
    return out


async def seed(factory, **kw):
    sent: list[tuple[str, str]] = []
    result = await seed_kb(factory, KB_DIR, enqueue=lambda t, i: sent.append((t, str(i))), **kw)
    return result, sent


async def test_seed_creates_expected_document_counts(session_factory):
    result, sent = await seed(session_factory)
    docs = await docs_by_type(session_factory)
    assert len(docs["faq"]) >= 15
    assert len(docs["policy"]) == 4
    assert len(docs["guide"]) == 4  # chon-xe, bao-duong-co-ban, do-chieu-cao + bang-size
    assert result == {"created": 24, "skipped": 0, "overwritten": 0}
    assert len(sent) == 24
    for d in (x for group in docs.values() for x in group.values()):
        assert d.is_active and d.content_hash == document_hash(d.title, d.content)
        assert d.indexed_hash is None and d.title and d.content.strip()
        assert chunk_document(d.source_type, d.title, d.content)


async def test_seed_does_not_overwrite_admin_edit(session_factory):
    await seed(session_factory)
    async with session_factory() as s:
        faq = (await s.scalars(select(KbDocument).where(KbDocument.source_type == "faq"))).first()
        faq.content = "Nội dung admin đã sửa"
        faq.content_hash = document_hash(faq.title, faq.content)
        await s.commit()
        slug = faq.source_id
    result, sent = await seed(session_factory)
    assert result == {"created": 0, "skipped": 24, "overwritten": 0} and sent == []
    assert (await docs_by_type(session_factory))["faq"][slug].content == "Nội dung admin đã sửa"


async def test_force_overwrites(session_factory):
    await seed(session_factory)
    async with session_factory() as s:
        faq = (await s.scalars(select(KbDocument).where(KbDocument.source_type == "faq"))).first()
        faq.content, slug = "Nội dung admin đã sửa", faq.source_id
        await s.commit()
    result, sent = await seed(session_factory, force=True)
    assert result["overwritten"] == 1 and sent == [("faq", slug)]
    assert (await docs_by_type(session_factory))["faq"][slug].content != "Nội dung admin đã sửa"


async def test_bang_size_regenerated_from_json(session_factory):
    await seed(session_factory)
    async with session_factory() as s:
        doc = await s.scalar(select(KbDocument).where(KbDocument.source_id == BANG_SIZE_SLUG))
        doc.content, doc.content_hash = "bảng sai", "x"
        await s.commit()
    result, sent = await seed(session_factory)  # even without --force
    assert result["overwritten"] == 1 and sent == [("guide", BANG_SIZE_SLUG)]
    doc = (await docs_by_type(session_factory))["guide"][BANG_SIZE_SLUG]
    assert doc.content == render_size_guide(load_size_chart())
    assert "| 168–176 | M |" in doc.content


def test_size_chart_ranges_are_contiguous_per_type():
    chart = load_size_chart()
    assert set(chart) == {"road", "mtb", "touring", "hybrid", "kids"}
    for bike_type, rows in chart.items():
        for row in rows:
            assert row["min_cm"] < row["max_cm"], bike_type
        for prev, nxt in zip(rows, rows[1:], strict=False):
            assert prev["max_cm"] == nxt["min_cm"], bike_type
        assert len({r["size"] for r in rows}) == len(rows)
    assert chart["kids"][0]["min_cm"] == 80


def test_catalog_fixture_valid():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    chart = load_size_chart()
    assert 28 <= len(catalog) <= 35
    assert len({p["id"] for p in catalog}) == len(catalog)
    assert len({p["slug"] for p in catalog}) == len(catalog)
    variants = [v for p in catalog for v in p["variants"]]
    assert len({v["id"] for v in variants}) == len(variants)
    assert len({v["sku"] for v in variants}) == len(variants)
    assert any(p["is_active"] is False for p in catalog)
    assert sum(1 for p in catalog if not p["is_active"]) == 1
    partly = [p for p in catalog if {v["stock"] == 0 for v in p["variants"]} == {True, False}]
    assert len(partly) >= 3  # sold out in some sizes only
    for p in catalog:
        assert p["variants"] and p["images"] and p["specs"] and p["description"]
        for v in p["variants"]:
            assert v["price"] > 0 and v["stock"] >= 0
        slug = p["category"]["slug"]
        if p["type"] == "bike":
            sizes = {r["size"] for r in chart[slug]}
            assert {v["attributes"]["size"] for v in p["variants"]} <= sizes, p["name"]


def test_lien_he_contains_hotline():
    text = (KB_DIR / "policy" / "lien-he.md").read_text(encoding="utf-8")
    assert "Hotline" in text and "giả lập" in text and "Email" in text


def test_size_chart_file_is_the_one_used():
    assert SIZE_CHART_PATH.exists()
