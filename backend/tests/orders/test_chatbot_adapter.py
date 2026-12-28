"""`SqlOrderService`, the order lookup behind the chatbot (#66, AC47)."""

import inspect
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.modules.chatbot.services import OrderService
from app.modules.chatbot.tools import ToolContext, execute_tool
from app.modules.orders.chatbot_adapter import SqlOrderService

from .conftest import insert_order, make_user


@pytest.fixture
def service(session_factory) -> SqlOrderService:
    return SqlOrderService(session_factory)


async def _order(session_factory, **kwargs) -> tuple[str, int]:
    user_id = await make_user(session_factory)
    order_id = await insert_order(
        session_factory, user_id, code="BK2612-0042", items=[(None, 2)], **kwargs
    )
    return user_id, order_id


async def _history(session_factory, order_id: int, *rows: tuple[str, datetime]) -> None:
    async with session_factory() as s:
        for to_status, at in rows:
            await s.execute(
                text(
                    "INSERT INTO order_status_history (order_id, to_status, created_at) "
                    "VALUES (:o, :t, :at)"
                ),
                {"o": order_id, "t": to_status, "at": at},
            )
        await s.commit()


def test_signature_matches_protocol():
    def params(fn):
        return {n: p.kind for n, p in inspect.signature(fn).parameters.items() if n != "self"}

    assert params(SqlOrderService.get_for_user) == params(OrderService.get_for_user)


async def test_own_order(service, session_factory):
    user_id, order_id = await _order(session_factory, status="paid")
    at = datetime(2026, 12, 1, tzinfo=UTC)
    await _history(session_factory, order_id, ("paid", at))

    order = await service.get_for_user("  bk2612-0042 ", user_id)

    assert (order.code, order.status, order.total) == ("BK2612-0042", "paid", 1_150_000)
    assert [(i.product_name, i.variant_label, i.quantity) for i in order.items] == [
        ("Product", "", 2)
    ]
    assert [(e.to_status, e.created_at) for e in order.history] == [("paid", at)]


async def test_missing_and_someone_elses_are_none(service, session_factory):
    user_id, _ = await _order(session_factory)
    other = await make_user(session_factory)

    assert await service.get_for_user("BK2612-0042", other) is None
    assert await service.get_for_user("BK0000-0000", user_id) is None


async def test_history_is_oldest_first(service, session_factory):
    user_id, order_id = await _order(session_factory, status="processing")
    at = datetime(2026, 12, 1, tzinfo=UTC)
    await _history(session_factory, order_id, ("processing", at + timedelta(hours=1)), ("paid", at))

    order = await service.get_for_user("BK2612-0042", user_id)

    assert [e.to_status for e in order.history] == ["paid", "processing"]


async def test_chat_tool_reads_the_real_order(service, session_factory):
    user_id, _ = await _order(session_factory, status="shipping")
    ctx = ToolContext(user_id=user_id, catalog=None, orders=service, size_chart=None)

    result = await execute_tool("get_order_status", {"order_code": "BK2612-0042"}, ctx)

    assert result["code"] == "BK2612-0042"
    assert result["status_label"]


async def test_nul_in_code_finds_nothing(service, session_factory):
    user_id, _ = await _order(session_factory)

    assert await service.get_for_user("BK\x00", user_id) is None
