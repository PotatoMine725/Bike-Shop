import asyncio
import json
from datetime import UTC, datetime

import pytest

from app.modules.chatbot.fake_services import (
    CUSTOMER_A_ID,
    FakeCatalog,
    FakeOrders,
    sample_orders,
)
from app.modules.chatbot.services import OrderEvent, OrderView
from app.modules.chatbot.size_chart import load_size_chart
from app.modules.chatbot.tools import TOOL_SPECS, ToolContext, execute_tool, status_label

CHART = load_size_chart()


def ctx(user_id: str | None = CUSTOMER_A_ID, orders: FakeOrders | None = None) -> ToolContext:
    return ToolContext(
        user_id=user_id,
        catalog=FakeCatalog(),
        orders=orders or FakeOrders(sample_orders()),
        size_chart=CHART,
    )


def test_tool_specs_are_exactly_four_with_expected_names():
    assert [t.name for t in TOOL_SPECS] == [
        "search_products",
        "get_product_detail",
        "recommend_frame_size",
        "get_order_status",
    ]
    for t in TOOL_SPECS:
        assert t.description and "user_id" not in t.parameters["properties"]  # CHAT-062
    frame = TOOL_SPECS[2].parameters
    assert frame["properties"]["bike_type"]["enum"] == ["road", "mtb", "touring", "hybrid", "kids"]


AERION_R7_IMAGE = (
    "https://res.cloudinary.com/dtcxoncos/image/upload/v1798516452/bikeshop/aerion/1-1.jpg"
)


async def test_search_returns_expected_shape():
    res = await execute_tool("search_products", {"query": "carbon", "category": "road"}, ctx())
    assert res == {
        "items": [
            {
                "product_id": 1,
                "name": "Aerion R7 Carbon",
                "brand": "Aerion",
                "category": "Xe đạp road",
                "min_price": 38_500_000,
                "in_stock": True,
                "image_url": AERION_R7_IMAGE,
                "url": "/products/aerion-r7-carbon",
            }
        ]
    }


async def test_search_limit_capped_at_5():
    assert len((await execute_tool("search_products", {}, ctx()))["items"]) == 5
    assert len((await execute_tool("search_products", {"limit": 2}, ctx()))["items"]) == 2
    res = await execute_tool("search_products", {"limit": 50}, ctx())
    assert res["error"]["code"] == "invalid_arguments"  # out of the 1..5 range


async def _priced(max_price: int, **args):
    res = await execute_tool(
        "search_products",
        {"category": "road", "brand": "aerion", "max_price": max_price, **args},
        ctx(),
    )
    return [(i["min_price"], i.get("over_budget_by")) for i in res["items"]]


async def test_search_allows_10_percent_over_budget_after_the_in_budget_ones():
    # Aerion road bikes in the fixture catalog: 38.5M, 21.9M, 7.5M
    assert await _priced(21_000_000) == [(7_500_000, None), (21_900_000, 900_000)]


async def test_search_over_budget_limit_is_exactly_10_percent():
    assert (21_900_000, 1_990_909) in await _priced(19_909_091)  # 110% = 21_900_000.1
    assert await _priced(19_909_090) == [(7_500_000, None)]  # 110% = 21_899_999.0


async def test_search_in_budget_items_fill_the_limit_first():
    assert await _priced(21_000_000, limit=1) == [(7_500_000, None)]


async def test_search_over_budget_takes_the_closest_to_the_budget_first():
    # the fixture lists 12.5M before 11.9M; both are within 10% of the budget
    budget = 11_363_637
    res = await execute_tool(
        "search_products", {"min_price": budget, "max_price": budget, "limit": 1}, ctx()
    )
    assert [i["min_price"] for i in res["items"]] == [11_900_000]


async def test_search_over_budget_respects_min_price_and_needs_max_price():
    assert await _priced(21_000_000, min_price=8_000_000) == [(21_900_000, 900_000)]
    res = await execute_tool("search_products", {"category": "road"}, ctx())
    assert all("over_budget_by" not in i for i in res["items"])


async def test_search_size_filter_affects_in_stock():
    res = await execute_tool(
        "search_products", {"query": "carbon", "category": "road", "size": "XS"}, ctx()
    )
    assert res["items"][0]["in_stock"] is False


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("get_product_detail", {}),
        ("get_product_detail", {"product_id": "abc"}),
        ("recommend_frame_size", {"height_cm": "abc", "bike_type": "road"}),
        ("recommend_frame_size", {"height_cm": 170, "bike_type": "bmx"}),
        ("recommend_frame_size", {"height_cm": 500, "bike_type": "road"}),
        ("get_order_status", {}),
        ("search_products", {"min_price": "rẻ"}),
    ],
)
async def test_invalid_arguments_return_error_not_exception(name, args):
    res = await execute_tool(name, args, ctx())
    assert res["error"]["code"] == "invalid_arguments" and res["error"]["message"]


async def test_non_dict_arguments_are_invalid():
    res = await execute_tool("search_products", "not a dict", ctx())  # type: ignore[arg-type]
    assert res["error"]["code"] == "invalid_arguments"


async def test_unknown_tool():
    res = await execute_tool("delete_order", {"code": "x"}, ctx())
    assert res["error"]["code"] == "unknown_tool"


async def test_get_product_detail_shape_and_missing():
    res = await execute_tool("get_product_detail", {"product_id": 1}, ctx())
    assert res["product_id"] == 1 and res["url"] == "/products/aerion-r7-carbon"
    assert res["rating"] is None and res["specs"]["Khung"] == "Carbon"
    assert {"variant_id", "attributes", "price", "compare_at_price", "stock"} == set(
        res["variants"][0]
    )
    for gone in (30, 9999):  # hidden and unknown look the same
        miss = await execute_tool("get_product_detail", {"product_id": gone}, ctx())
        assert miss["error"]["code"] == "not_found"


async def test_detail_description_truncated_to_600():
    catalog = FakeCatalog()
    catalog._all[0]["description"] = "x" * 2000
    c = ToolContext(user_id=None, catalog=catalog, orders=FakeOrders({}), size_chart=CHART)
    res = await execute_tool("get_product_detail", {"product_id": 1}, c)
    assert len(res["description"]) == 600 and res["description"].endswith("…")


def _boundaries():
    for bike_type, rows in CHART.items():
        for i, row in enumerate(rows):
            yield bike_type, row["min_cm"], row, True  # lower bound belongs to the row
            if i == len(rows) - 1:
                yield bike_type, row["max_cm"], row, True  # last row is closed on both ends
            else:
                yield bike_type, row["max_cm"], rows[i + 1], True  # upper bound = next row


@pytest.mark.parametrize(("bike_type", "height", "row", "_"), list(_boundaries()))
async def test_frame_size_boundaries_for_every_bike_type(bike_type, height, row, _):
    res = await execute_tool(
        "recommend_frame_size", {"height_cm": height, "bike_type": bike_type}, ctx()
    )
    assert res == {
        "size": row["size"],
        "height_range_cm": [row["min_cm"], row["max_cm"]],
        "note": row["note"],
    }


async def test_kids_below_120_cm_supported():
    res = await execute_tool("recommend_frame_size", {"height_cm": 100, "bike_type": "kids"}, ctx())
    assert res["size"] == "14 inch"
    res = await execute_tool("recommend_frame_size", {"height_cm": 80, "bike_type": "kids"}, ctx())
    assert res["size"] == "12 inch"


async def test_frame_size_out_of_range_error():
    for height, bike_type in ((100, "road"), (149, "mtb"), (151, "kids"), (210, "kids")):
        res = await execute_tool(
            "recommend_frame_size", {"height_cm": height, "bike_type": bike_type}, ctx()
        )
        assert res["error"]["code"] == "out_of_range", (height, bike_type)


async def test_order_guest_gets_login_required():
    res = await execute_tool("get_order_status", {"order_code": "BK2612-0042"}, ctx(None))
    assert res["error"]["code"] == "login_required"


async def test_order_other_users_order_same_as_missing():
    other = await execute_tool(
        "get_order_status", {"order_code": "BK2612-0050"}, ctx(CUSTOMER_A_ID)
    )
    missing = await execute_tool(
        "get_order_status", {"order_code": "BK2612-9999"}, ctx(CUSTOMER_A_ID)
    )
    assert other["error"]["code"] == "not_found"
    assert json.dumps(other, sort_keys=True) == json.dumps(missing, sort_keys=True)


async def test_order_code_normalized_case_and_spaces():
    res = await execute_tool(
        "get_order_status", {"order_code": " bk2612-0042 "}, ctx(CUSTOMER_A_ID)
    )
    assert res["code"] == "BK2612-0042" and res["status_label"] == "Đang giao"


async def test_order_history_sorted_even_if_service_returns_shuffled():
    code, (_, view) = next(iter(sample_orders().items()))
    shuffled = OrderView(**{**view.model_dump(), "history": list(reversed(view.history))})
    c = ctx(CUSTOMER_A_ID, FakeOrders({code: (CUSTOMER_A_ID, shuffled)}))
    res = await execute_tool("get_order_status", {"order_code": code}, c)
    assert [h["status"] for h in res["history"]] == [
        "pending_payment",
        "paid",
        "processing",
        "shipping",
    ]
    assert res["history"][0]["status_label"] == "Chờ thanh toán"


async def test_order_history_same_timestamp_keeps_original_order():
    t = datetime(2026, 12, 1, tzinfo=UTC)
    _, base = sample_orders()["BK2612-0042"]
    view = OrderView(
        **{
            **base.model_dump(),
            "history": [OrderEvent(to_status=s, created_at=t) for s in ("paid", "processing")],
        }
    )
    res = await execute_tool(
        "get_order_status",
        {"order_code": base.code},
        ctx(CUSTOMER_A_ID, FakeOrders({base.code: (CUSTOMER_A_ID, view)})),
    )
    assert [h["status"] for h in res["history"]] == ["paid", "processing"]


async def test_order_result_has_only_whitelisted_keys():
    res = await execute_tool("get_order_status", {"order_code": "BK2612-0042"}, ctx(CUSTOMER_A_ID))
    assert set(res) == {"code", "status", "status_label", "created_at", "total", "items", "history"}
    assert set(res["items"][0]) == {"product_name", "variant_label", "quantity"}
    assert set(res["history"][0]) == {"status", "status_label", "at"}
    json.dumps(res)  # JSON-serializable


async def test_tool_timeout_returns_timeout_error():
    class Slow(FakeCatalog):
        async def search(self, **kw):
            await asyncio.sleep(1)
            return []

    c = ToolContext(user_id=None, catalog=Slow(), orders=FakeOrders({}), size_chart=CHART)
    res = await execute_tool("search_products", {"query": "xe"}, c, timeout=0.05)
    assert res["error"]["code"] == "timeout"


async def test_unexpected_service_error_becomes_internal_error():
    class Broken(FakeCatalog):
        async def search(self, **kw):
            raise RuntimeError("db down: secret detail")

    c = ToolContext(user_id=None, catalog=Broken(), orders=FakeOrders({}), size_chart=CHART)
    res = await execute_tool("search_products", {}, c)
    assert res["error"]["code"] == "internal_error" and "secret" not in json.dumps(res)


def test_status_label_covers_all_seven_statuses():
    labels = [
        status_label(s)
        for s in (
            "pending_payment",
            "paid",
            "processing",
            "shipping",
            "delivered",
            "cancelled",
            "refunded",
        )
    ]
    assert labels == [
        "Chờ thanh toán",
        "Đã thanh toán",
        "Đang xử lý",
        "Đang giao",
        "Đã giao",
        "Đã huỷ",
        "Đã hoàn tiền",
    ]
    assert status_label("weird") == "weird"
