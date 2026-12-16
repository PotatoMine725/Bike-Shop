from app.modules.chatbot.cards import CardMarkerFilter, build_cards, collect_snapshots

SNAP = {
    1: {
        "name": "Xe 1",
        "min_price": 1_000_000,
        "image_url": "/a.jpg",
        "url": "/products/x1",
        "in_stock": True,
    },
    2: {
        "name": "Xe 2",
        "min_price": 2_000_000,
        "image_url": None,
        "url": "/products/x2",
        "in_stock": False,
    },
    3: {
        "name": "Xe 3",
        "min_price": 3_000_000,
        "image_url": "/c.jpg",
        "url": "/products/x3",
        "in_stock": True,
    },
    4: {
        "name": "Xe 4",
        "min_price": 4_000_000,
        "image_url": "/d.jpg",
        "url": "/products/x4",
        "in_stock": True,
    },
}


def run(*chunks: str) -> tuple[str, str, list[int]]:
    f = CardMarkerFilter()
    streamed = "".join(f.feed(c) for c in chunks)
    rest, ids = f.finish()
    return streamed, rest, ids


def test_marker_split_across_tokens_never_leaks():
    streamed, rest, ids = run("Xin ", "[[car", "ds:1,2]]")
    assert streamed + rest == "Xin " and "[" not in streamed and ids == [1, 2]


def test_text_without_marker_passes_through_immediately():
    f = CardMarkerFilter()
    assert f.feed("Chào bạn") == "Chào bạn"
    assert f.feed(", mình giúp gì?") == ", mình giúp gì?"
    assert f.finish() == ("", [])


def test_single_bracket_not_marker():
    streamed, rest, ids = run("Giá [rẻ] nhé [", "1] ok")
    assert streamed + rest == "Giá [rẻ] nhé [1] ok" and ids == []


def test_trailing_single_bracket_is_held_then_released():
    f = CardMarkerFilter()
    assert f.feed("a [") == "a "  # might become '[['
    assert f.feed("x") == "[x"


def test_unclosed_marker_dropped_and_no_ids():
    streamed, rest, ids = run("Xem nhé\n[[cards:1,", "2")
    assert (streamed + rest).strip() == "Xem nhé" and ids == []


def test_marker_in_the_middle_is_removed_and_text_continues():
    streamed, rest, ids = run("A [[cards:3]] B")
    assert streamed + rest == "A  B" and ids == [3]


def test_multiple_markers_collect_ids_in_order():
    _, _, ids = run("[[cards:2]]x[[cards:1,3]]")
    assert ids == [2, 1, 3]


def test_garbage_ids_ignored():
    _, _, ids = run("[[cards:1,abc, 2 ,-5,]]")
    assert ids == [1, 2]


def test_non_card_double_bracket_kept_as_text_is_not_swallowed_forever():
    streamed, rest, ids = run("[[ghi chú]] xong")
    assert ids == [] and "xong" in streamed + rest


def test_ids_not_in_snapshots_rejected():
    assert [c["product_id"] for c in build_cards([1, 99, 2], SNAP)] == [1, 2]


def test_max_three_and_dedupe():
    assert [c["product_id"] for c in build_cards([1, 1, 2, 3, 4], SNAP)] == [1, 2, 3]
    assert [c["product_id"] for c in build_cards([1, 2, 3, 4], SNAP, limit=2)] == [1, 2]


def test_cards_use_snapshot_price_not_db():
    card = build_cards([1], SNAP)[0]
    assert card == {
        "product_id": 1,
        "name": "Xe 1",
        "price": 1_000_000,
        "image_url": "/a.jpg",
        "url": "/products/x1",
        "in_stock": True,
    }


def test_user_typed_marker_never_creates_cards():
    # The filter only sees what the model streams; ids still must be in the tool snapshots.
    assert build_cards([1, 2], {}) == []


def test_collect_snapshots_from_search_and_detail():
    into: dict[int, dict] = {}
    collect_snapshots(
        "search_products",
        {
            "items": [
                {
                    "product_id": 1,
                    "name": "Xe 1",
                    "brand": "A",
                    "category": "c",
                    "min_price": 5,
                    "in_stock": True,
                    "url": "/products/x1",
                }
            ]
        },
        into,
    )
    assert into[1] == {
        "name": "Xe 1",
        "min_price": 5,
        "image_url": None,
        "url": "/products/x1",
        "in_stock": True,
    }
    collect_snapshots(
        "get_product_detail",
        {
            "product_id": 2,
            "name": "Xe 2",
            "url": "/products/x2",
            "variants": [
                {"variant_id": 1, "price": 9, "stock": 0, "attributes": {}},
                {"variant_id": 2, "price": 7, "stock": 3, "attributes": {}},
            ],
        },
        into,
    )
    assert into[2]["min_price"] == 7 and into[2]["in_stock"] is True
    collect_snapshots("get_order_status", {"code": "X"}, into)  # ignored
    collect_snapshots("search_products", {"error": {"code": "timeout"}}, into)  # ignored
    assert set(into) == {1, 2}
