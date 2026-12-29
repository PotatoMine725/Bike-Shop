import pytest
from pydantic import ValidationError

from app.modules.chatbot.chunker import (
    ProductIndexView,
    build_product_text,
    chunk_document,
    chunk_text,
    content_hash,
)


def product(**kw) -> ProductIndexView:
    base = dict(
        id=1,
        name="Giant Escape 3",
        type="hybrid",
        category_name="Xe đạp hybrid",
        category_slug="hybrid",
        brand_name="Giant",
        brand_slug="giant",
        specs={"Khung": "Nhôm ALUXX", "Bộ truyền động": "Shimano 3x7"},
        description="Xe đi phố và đường dài nhẹ nhàng.",
    )
    return ProductIndexView(**{**base, **kw})


def test_product_text_excludes_price_stock_size_rating():
    text = build_product_text(product())
    assert text.splitlines()[0] == "Giant Escape 3 – hybrid – Xe đạp hybrid – Giant"
    assert "Khung: Nhôm ALUXX" in text and "Bộ truyền động: Shimano 3x7" in text
    for banned in ("price", "stock", "rating"):
        with pytest.raises(ValidationError):  # the view cannot even carry live data
            product(**{banned: 1})


def test_product_with_empty_specs_and_description_still_one_chunk():
    p = product(specs={}, description="")
    text = build_product_text(p)
    assert text == "Giant Escape 3 – hybrid – Xe đạp hybrid – Giant"
    assert chunk_document("product", p.name, text) == [text]


def test_long_text_splits_with_overlap_and_contiguous_indexes():
    paras = [f"Đoạn {i}. " + ("Khung nhôm rất nhẹ. " * 50) for i in range(3)]
    chunks = chunk_text("\n\n".join(paras), max_chars=1800, overlap=150)
    assert len(chunks) >= 2
    assert all(len(c) <= 1800 for c in chunks)
    for prev, nxt in zip(chunks, chunks[1:], strict=False):
        assert nxt.startswith(prev[-100:]) or prev[-100:] in nxt[:200]


def test_text_without_any_break_is_hard_cut():
    chunks = chunk_text("x" * 5000, max_chars=1800, overlap=150)
    assert all(len(c) <= 1800 for c in chunks)
    assert len(chunks) >= 3


def test_short_text_is_single_chunk_and_blank_is_empty():
    assert chunk_text("ngắn") == ["ngắn"]
    assert chunk_text("  \n ") == []


def test_faq_is_single_chunk():
    assert chunk_document("faq", "Bảo hành bao lâu?", "5 năm cho khung.") == [
        "Bảo hành bao lâu?\n5 năm cho khung."
    ]


def test_policy_split_on_headings_with_title_prefix():
    content = "Mở đầu.\n\n## Khung xe\nBảo hành 5 năm.\n\n## Phụ tùng\nBảo hành 6 tháng."
    chunks = chunk_document("policy", "Chính sách bảo hành", content)
    assert chunks == [
        "Chính sách bảo hành\nMở đầu.",
        "Chính sách bảo hành › Khung xe\nBảo hành 5 năm.",
        "Chính sách bảo hành › Phụ tùng\nBảo hành 6 tháng.",
    ]


def test_long_section_is_split_and_every_part_keeps_the_prefix():
    body = "\n\n".join(f"Câu dài số {i}. " + "abc " * 200 for i in range(6))
    chunks = chunk_document("guide", "Chọn xe", f"## Mục dài\n{body}")
    assert len(chunks) > 1
    assert all(c.startswith("Chọn xe › Mục dài\n") and len(c) <= 1800 for c in chunks)


def test_unknown_source_type_raises():
    with pytest.raises(ValueError):
        chunk_document("blog", "t", "c")


def test_content_hash_stable_and_sensitive():
    assert content_hash("a") == content_hash("a")
    assert content_hash("a") != content_hash("b")
    assert len(content_hash("a")) == 64
