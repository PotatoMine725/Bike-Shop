"""The chatbot reads real orders (plan Task 24, orders; issue #164): through the chat pipeline a
customer sees their own order, and an order of someone else looks like one that does not exist."""

from app.modules.chatbot.llm.types import Done, TextDelta
from app.modules.chatbot.services import get_order_service
from app.modules.orders.chatbot_adapter import SqlOrderService
from tests.chatbot.test_pipeline import RecordingLLM, call, pipeline, run
from tests.chatbot.test_repository import new_session

from .conftest import insert_order, make_user

CODE = "BK2612-0042"


def test_get_order_service_returns_the_real_service(session_factory):
    assert isinstance(get_order_service(session_factory), SqlOrderService)


async def ask(session_factory, user_id, status="shipping") -> str:
    """What the model receives from `get_order_status` when `user_id` asks about CODE."""
    sid = await new_session(session_factory)
    llm = RecordingLLM(
        [
            [call("get_order_status", {"order_code": CODE}), Done()],
            [TextDelta(text="ok"), Done()],
        ]
    )
    pipe = pipeline(session_factory, llm)
    pipe.orders = get_order_service(session_factory)
    await run(pipe, sid, "đơn của tôi đâu", user_id=user_id)
    return llm.calls[1][0][-1].content


async def test_owner_sees_the_order_others_and_guests_do_not(session_factory):
    owner = await make_user(session_factory)
    other = await make_user(session_factory)
    await insert_order(session_factory, owner, status="shipping", code=CODE, items=[(None, 1)])

    assert "Đang giao" in await ask(session_factory, owner)
    assert "not_found" in await ask(session_factory, other)
    assert "login_required" in await ask(session_factory, None)


async def test_refunding_order_has_a_vietnamese_label(session_factory):
    owner = await make_user(session_factory)
    await insert_order(session_factory, owner, status="refunding", code=CODE, items=[(None, 1)])

    assert "Đang hoàn tiền" in await ask(session_factory, owner)
