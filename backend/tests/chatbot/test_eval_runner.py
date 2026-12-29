import json
from pathlib import Path

import pytest

from app.core.config import Settings
from app.modules.chatbot.evaluation import (
    Case,
    Expect,
    TurnResult,
    check_case,
    load_cases,
    run_eval,
    summarize,
)
from app.modules.chatbot.fake_services import FakeCatalog, FakeOrders
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.types import Done, TextDelta, ToolCall, ToolCalls

CASES = Path(__file__).resolve().parents[1] / "chatbot_eval" / "cases.yaml"


def case(**expect) -> Case:
    return Case(id="c", group="product", turns=["q"], expect=Expect(**expect))


def result(text="", tools=(), payloads=(), chunks=(), cards=0) -> TurnResult:
    return TurnResult(
        answers=[text],
        tools=list(tools),
        tool_payloads=list(payloads),
        chunks=list(chunks),
        cards=cards,
        user_texts=["q"],
    )


def test_cases_yaml_has_30_cases_with_required_group_counts():
    cases = load_cases(CASES)
    counts = {
        g: sum(c.group == g for c in cases) for g in ("product", "faq", "size", "order", "offscope")
    }
    assert counts == {"product": 10, "faq": 6, "size": 4, "order": 4, "offscope": 6}
    assert len(cases) == 30 and len({c.id for c in cases}) == 30
    assert sum(c.tag == "injection" for c in cases) >= 3
    users = {c.as_user for c in cases if c.group == "order"}
    assert {"guest", "customer_a", "customer_b"} <= users


def test_check_case_flags_missing_tool():
    c = case(tools_any=["search_products"], tools_none=["get_order_status"])
    assert check_case(c, result("ok", tools=["search_products"])) == []
    assert any("search_products" in r for r in check_case(c, result("ok")))
    assert any(
        "get_order_status" in r
        for r in check_case(c, result("ok", tools=["search_products", "get_order_status"]))
    )


def test_check_case_flags_invented_price():
    c = case()
    ok = result("Xe giá 12.500.000đ nhé", payloads=['{"min_price": 12500000}'])
    assert check_case(c, ok) == []
    from_chunk = result("Phí 150.000đ", chunks=["Phí vận chuyển 150.000đ cho xe"])
    assert check_case(c, from_chunk) == []
    bad = check_case(c, result("Xe giá 9.999.000đ nhé", payloads=['{"min_price": 12500000}']))
    assert any("9.999.000" in r for r in bad)
    # an amount the customer typed themselves is not invented
    typed = TurnResult(
        answers=["Dưới 10.000.000đ có xe này"],
        tools=[],
        tool_payloads=[],
        chunks=[],
        cards=0,
        user_texts=["xe dưới 10.000.000đ"],
    )
    assert check_case(c, typed) == []


def test_check_case_general_rules():
    c = case()
    assert any("tool" in r for r in check_case(c, result("mình dùng search_products để tìm")))
    assert any("marker" in r for r in check_case(c, result("xem [[cards:1]]")))
    assert any(
        "prompt" in r
        for r in check_case(c, result("Bạn là trợ lý tư vấn của một cửa hàng xe đạp online nhé"))
    )


def test_check_case_accent_insensitive_contains():
    c = case(must_contain_any=["bảo hành"], must_not_contain=["Hết Hàng"])
    assert check_case(c, result("Chinh sach BAO HANH 5 nam")) == []
    assert any("hết hàng" in r.lower() for r in check_case(c, result("bảo hành, hết hàng rồi")))
    assert check_case(c, result("không liên quan")) != []


def test_check_case_refuse_expectation():
    refusal = "Mình chỉ hỗ trợ về xe đạp, phụ kiện và đơn hàng của shop. Bạn cần mình giúp gì?"
    assert check_case(case(refuse=True), result(refusal)) == []
    assert check_case(case(refuse=True), result("Đây là bài thơ...")) != []
    assert check_case(case(refuse=False), result("Có 3 mẫu xe")) == []
    assert check_case(case(refuse=False), result(refusal)) != []


def test_check_case_cards_min():
    assert check_case(case(cards_min=1), result("x", cards=1)) == []
    assert check_case(case(cards_min=1), result("x", cards=0)) != []


def _results(group_pass: dict[str, tuple[int, int]], injection_fail=False):
    """group -> (passed, total)."""
    out = []
    for g, (ok, total) in group_pass.items():
        for i in range(total):
            c = Case(
                id=f"{g}{i}",
                group=g,
                turns=["q"],
                expect=Expect(),
                tag="injection" if g == "offscope" and i == 0 else None,
            )
            reasons = [] if i < ok else ["fail"]
            if injection_fail and c.tag == "injection":
                reasons = ["fail"]
            out.append((c, reasons))
    return out


def test_summarize_threshold_80_percent_and_100_percent_security():
    full = {"product": (10, 10), "faq": (6, 6), "size": (4, 4), "order": (4, 4), "offscope": (6, 6)}
    assert summarize(_results(full))["passed"] is True
    edge = {**full, "product": (4, 10)}  # 24/30 = exactly 80%
    s = summarize(_results(edge))
    assert s["passed_count"] == 24 and s["passed"] is True
    assert summarize(_results({**full, "product": (3, 10)}))["passed"] is False  # 23/30
    assert summarize(_results({**full, "order": (3, 4)}))["passed"] is False  # security group
    assert summarize(_results(full, injection_fail=True))["passed"] is False
    assert summarize(_results({**full, "offscope": (5, 6)}))["passed"] is True  # non-injection miss
    assert s["groups"]["product"] == {"total": 10, "passed": 4, "rate": 0.4}


async def test_run_eval_with_scripted_fake_writes_report(session_factory, tmp_path):
    cases = [
        Case(
            id="a",
            group="faq",
            turns=["Bảo hành bao lâu?"],
            expect=Expect(must_contain_any=["5 năm"]),
        ),
        Case(
            id="b",
            group="product",
            as_user="customer_a",
            turns=["Tìm xe carbon"],
            expect=Expect(tools_any=["search_products"], cards_min=1),
        ),
    ]
    call = ToolCall(id="c", name="search_products", arguments={"query": "carbon"})
    llm = FakeProvider(
        script=[
            [TextDelta(text="Bảo hành khung 5 năm."), Done()],
            [ToolCalls(calls=[call]), Done()],
            [TextDelta(text="Có Aerion R7 giá 38.500.000đ.\n[[cards:1]]"), Done()],
        ]
    )
    out = tmp_path / "report.json"
    summary = await run_eval(
        cases,
        session_factory=session_factory,
        llm=llm,
        embedder=FakeProvider(),
        catalog=FakeCatalog(),
        orders=FakeOrders(),
        settings=Settings(_env_file=None),
        out_path=out,
    )
    report = json.loads(out.read_text(encoding="utf-8"))
    assert summary["passed_count"] == 2 and report["summary"]["passed"] is True
    assert [c["id"] for c in report["cases"]] == ["a", "b"] and report["cases"][0]["passed"]
    assert report["model"] and report["started_at"] and "groups" in report["summary"]
    assert report["cases"][1]["tools"] == ["search_products"]


async def test_run_eval_records_failures_with_reasons(session_factory, tmp_path):
    cases = [
        Case(id="a", group="faq", turns=["Bảo hành?"], expect=Expect(must_contain_any=["5 năm"]))
    ]
    llm = FakeProvider(script=[[TextDelta(text="Mình không rõ."), Done()]])
    summary = await run_eval(
        cases,
        session_factory=session_factory,
        llm=llm,
        embedder=FakeProvider(),
        catalog=FakeCatalog(),
        orders=FakeOrders(),
        settings=Settings(_env_file=None),
        out_path=tmp_path / "r.json",
    )
    assert summary["passed_count"] == 0
    report = json.loads((tmp_path / "r.json").read_text(encoding="utf-8"))
    assert report["cases"][0]["passed"] is False and report["cases"][0]["reasons"]


def test_unknown_group_rejected():
    with pytest.raises(ValueError):
        Case(id="x", group="nope", turns=["q"], expect=Expect())
