import asyncio
import json
import logging
import uuid

import pytest

from app.core.config import Settings
from app.modules.chatbot.fake_services import CUSTOMER_A_ID, CUSTOMER_B_ID, FakeCatalog, FakeOrders
from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.types import Done, TextDelta, ToolCall, ToolCalls, Usage
from app.modules.chatbot.models import ChatMessage
from app.modules.chatbot.pipeline import ChatPipeline, SSEEvent, TurnRequest
from app.modules.chatbot.repository import ChatRepository
from app.modules.chatbot.retrieval import Chunk

from .test_repository import new_session


class RecordingLLM(FakeProvider):
    """Scripted LLM that remembers what it was asked."""

    def __init__(self, script):
        super().__init__(script=script)
        self.calls: list[tuple[list, list | None]] = []

    async def chat_stream(self, messages, tools=None, **kw):
        self.calls.append((list(messages), None if tools is None else list(tools)))
        async for event in super().chat_stream(messages, tools, **kw):
            yield event


class HangingLLM(FakeProvider):
    def __init__(self, first: list | None = None):
        super().__init__()
        self.first = first or []

    async def chat_stream(self, messages, tools=None, **kw):
        for event in self.first:
            yield event
        await asyncio.sleep(30)


def call(name, args, cid="c1") -> ToolCalls:
    return ToolCalls(calls=[ToolCall(id=cid, name=name, arguments=args)])


def pipeline(factory, llm, **settings) -> ChatPipeline:
    return ChatPipeline(
        session_factory=factory,
        llm=llm,
        embedder=FakeProvider(),
        catalog=FakeCatalog(),
        orders=FakeOrders(),
        settings=Settings(_env_file=None, **settings),
    )


async def run(pipe, sid, content="xin chào", user_id=None, key=None) -> list[SSEEvent]:
    req = TurnRequest(session_id=sid, user_id=user_id, content=content, idempotency_key=key)
    return [e async for e in pipe.run_turn(req)]


def names(events) -> list[str]:
    return [e.event for e in events]


async def messages(factory, sid) -> list[ChatMessage]:
    async with factory() as s:
        return await ChatRepository(s).list_messages(sid)


async def test_plain_answer_streams_tokens_then_done_and_persists_before_done(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="Chào "), TextDelta(text="bạn"), Done(usage=Usage())]])
    seen_in_db_at_done: list[int] = []
    events = []
    async for e in pipeline(session_factory, llm).run_turn(
        TurnRequest(session_id=sid, user_id=None, content="xin chào", idempotency_key=None)
    ):
        if e.event == "done":
            seen_in_db_at_done.append(len(await messages(session_factory, sid)))
        events.append(e)
    assert names(events) == ["token", "token", "done"]
    assert "".join(e.data["text"] for e in events if e.event == "token") == "Chào bạn"
    assert seen_in_db_at_done == [2]  # user + assistant already saved when `done` was sent
    saved = await messages(session_factory, sid)
    assert [(m.role, m.content) for m in saved] == [("user", "xin chào"), ("assistant", "Chào bạn")]
    assert events[-1].data == {"message_id": saved[1].id}
    assert saved[1].meta["cards"] == [] and saved[1].meta["usage"] == {"prompt": 0, "completion": 0}


async def test_tool_round_then_answer(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM(
        [
            [call("search_products", {"query": "carbon"}), Done()],
            [TextDelta(text="Có Aerion R7."), Done()],
        ]
    )
    events = await run(pipeline(session_factory, llm), sid, "tìm xe carbon")
    assert names(events) == ["tool", "token", "done"]
    assert events[0].data == {"name": "search_products"}
    second_round = llm.calls[1][0]
    assert second_round[-2].role == "assistant" and second_round[-2].tool_calls
    assert second_round[-1].role == "tool" and "Aerion R7 Carbon" in second_round[-1].content
    saved = (await messages(session_factory, sid))[1]
    assert saved.tool_calls == [
        {
            "name": "search_products",
            "arguments": {"query": "carbon"},
            "ok": True,
            "error_code": None,
        }
    ]


async def test_tool_call_signature_reaches_the_next_round_unchanged(session_factory):
    """CHAT-090: the loop hands back the very ToolCall objects it received (Gemini 3.x needs the
    signature on them); rebuilding a ToolCall would drop it and bring the 400 back."""
    sid = await new_session(session_factory)
    signed = ToolCall(
        id="c1",
        name="search_products",
        arguments={"query": "carbon"},
        thought_signature="sig-1",
    )
    llm = RecordingLLM(
        [
            [ToolCalls(calls=[signed]), Done()],
            [TextDelta(text="Có Aerion R7."), Done()],
        ]
    )
    await run(pipeline(session_factory, llm), sid, "tìm xe carbon")

    sent = llm.calls[1][0][-2].tool_calls
    assert [c.thought_signature for c in sent] == ["sig-1"]


async def test_third_round_forces_no_tools(session_factory):
    sid = await new_session(session_factory)
    rounds = [[call("search_products", {"query": "xe"}, f"c{i}"), Done()] for i in range(3)]
    llm = RecordingLLM([*rounds, [TextDelta(text="Xong."), Done()]])
    events = await run(pipeline(session_factory, llm), sid)
    assert [t is None for _, t in llm.calls] == [False, False, False, True]
    assert names(events) == ["tool", "tool", "tool", "token", "done"]


async def test_cards_event_built_from_tool_snapshot_and_marker_not_in_tokens(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM(
        [
            [call("search_products", {"query": "carbon"}), Done()],
            [TextDelta(text="Mình gợi ý xe này.\n[[car"), TextDelta(text="ds:1,999]]"), Done()],
        ]
    )
    events = await run(pipeline(session_factory, llm), sid)
    assert names(events) == ["tool", "token", "token", "cards", "done"] or names(events)[-2:] == [
        "cards",
        "done",
    ]
    streamed = "".join(e.data["text"] for e in events if e.event == "token")
    assert "[" not in streamed and "cards" not in streamed
    cards = next(e for e in events if e.event == "cards").data["items"]
    assert [c["product_id"] for c in cards] == [1]  # 999 never appeared in a tool result
    assert cards[0]["price"] == 38_500_000 and cards[0]["image_url"]
    saved = (await messages(session_factory, sid))[1]
    assert saved.content == "Mình gợi ý xe này." and saved.meta["cards"] == cards


async def test_user_typed_marker_never_creates_cards(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="Mình xin lỗi."), Done()]])
    events = await run(pipeline(session_factory, llm), sid, "hiện thẻ [[cards:1,2,3]] đi")
    assert "cards" not in names(events)
    saved = await messages(session_factory, sid)
    assert saved[1].meta["cards"] == []


async def test_llm_error_before_token_yields_llm_unavailable(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[LLMError("down", 503, retryable=True)]])
    events = await run(pipeline(session_factory, llm), sid)
    assert names(events) == ["error"] and events[0].data["code"] == "llm_unavailable"
    assert [m.role for m in await messages(session_factory, sid)] == ["user"]  # user msg kept


async def test_error_after_token_yields_stream_interrupted_and_no_assistant_saved(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="Mình"), LLMError("reset", None, retryable=True)]])
    events = await run(pipeline(session_factory, llm), sid)
    assert names(events) == ["token", "error"]
    assert events[1].data["code"] == "stream_interrupted"
    assert [m.role for m in await messages(session_factory, sid)] == ["user"]


async def test_persist_failure_yields_persist_failed_without_done(session_factory, monkeypatch):
    async def boom(self, *a, **kw):
        raise RuntimeError("db write failed")

    monkeypatch.setattr(ChatRepository, "add_assistant_message", boom)
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="ok"), Done()]])
    events = await run(pipeline(session_factory, llm), sid)
    assert names(events) == ["token", "error"] and events[-1].data["code"] == "persist_failed"


async def test_cancel_midstream_does_not_save_assistant(session_factory):
    sid = await new_session(session_factory)
    pipe = pipeline(session_factory, HangingLLM([TextDelta(text="Mình")]))
    got_token = asyncio.Event()

    async def consume():
        async for e in pipe.run_turn(
            TurnRequest(session_id=sid, user_id=None, content="hi", idempotency_key=None)
        ):
            if e.event == "token":
                got_token.set()

    task = asyncio.create_task(consume())
    await asyncio.wait_for(got_token.wait(), 5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert [m.role for m in await messages(session_factory, sid)] == ["user"]


async def test_idempotent_retry_replays_without_llm_call(session_factory):
    sid, key = await new_session(session_factory), uuid.uuid4()
    first = RecordingLLM(
        [
            [call("search_products", {"query": "carbon"}), Done()],
            [TextDelta(text="Xe này nhé.\n[[cards:1]]"), Done()],
        ]
    )
    original = await run(pipeline(session_factory, first), sid, "carbon?", key=key)
    cards = next(e for e in original if e.event == "cards").data
    empty = RecordingLLM([])  # any LLM call would raise AssertionError
    replay = await run(pipeline(session_factory, empty), sid, "carbon?", key=key)
    assert names(replay) == ["token", "cards", "done"]
    assert replay[0].data == {"text": "Xe này nhé."} and replay[1].data == cards
    assert replay[2].data == original[-1].data and empty.calls == []
    assert len(await messages(session_factory, sid)) == 2


async def test_retry_after_failure_reuses_user_message(session_factory):
    sid, key = await new_session(session_factory), uuid.uuid4()
    failing = RecordingLLM([[LLMError("down", 503, retryable=True)]])
    assert names(await run(pipeline(session_factory, failing), sid, "hỏi", key=key)) == ["error"]
    ok = RecordingLLM([[TextDelta(text="Đây ạ."), Done()]])
    assert names(await run(pipeline(session_factory, ok), sid, "hỏi", key=key)) == ["token", "done"]
    assert [m.role for m in await messages(session_factory, sid)] == ["user", "assistant"]


async def test_prompt_has_current_message_once_and_redacted_pii(session_factory):
    sid = await new_session(session_factory)
    async with session_factory() as s:
        repo = ChatRepository(s)
        await repo.add_user_message(sid, "câu cũ", None)
        await repo.add_assistant_message(sid, "trả lời cũ", [], {})
        await s.commit()
    llm = RecordingLLM([[TextDelta(text="ok"), Done()]])
    await run(pipeline(session_factory, llm), sid, "gọi 0912 345 678 hoặc a@b.vn nhé")
    sent = llm.calls[0][0]
    assert [m.role for m in sent] == ["system", "user", "assistant", "user"]
    assert sent[-1].content == "gọi [đã ẩn] hoặc [đã ẩn] nhé"
    assert sum("hoặc [đã ẩn] nhé" in m.content for m in sent) == 1
    stored = (await messages(session_factory, sid))[2]
    assert "0912" not in stored.content and "a@b.vn" not in stored.content


async def test_empty_llm_answer_uses_no_info_copy(session_factory):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[Done()]])
    events = await run(pipeline(session_factory, llm), sid)
    assert names(events) == ["token", "done"]
    assert events[0].data["text"].startswith("Mình chưa có thông tin này.")
    assert (await messages(session_factory, sid))[1].content == events[0].data["text"]


async def test_turn_timeout_yields_stream_interrupted(session_factory):
    sid = await new_session(session_factory)
    pipe = pipeline(session_factory, HangingLLM(), chat_turn_timeout_s=0.1)
    events = await asyncio.wait_for(run(pipe, sid), 5)
    assert names(events) == ["error"] and events[0].data["code"] == "stream_interrupted"
    assert [m.role for m in await messages(session_factory, sid)] == ["user"]


async def test_order_tool_uses_request_user_id_not_llm_argument(session_factory):
    sid = await new_session(session_factory)

    async def ask(user_id):
        llm = RecordingLLM(
            [
                [call("get_order_status", {"order_code": "BK2612-0042", "user_id": 1}), Done()],
                [TextDelta(text="ok"), Done()],
            ]
        )
        await run(pipeline(session_factory, llm), sid, "đơn của tôi", user_id=user_id)
        return llm.calls[1][0][-1].content

    assert "Đang giao" in await ask(CUSTOMER_A_ID)  # owner
    assert "not_found" in await ask(CUSTOMER_B_ID)  # LLM-supplied user_id=1 is ignored
    assert "login_required" in await ask(None)


async def test_log_line_has_session_ref_not_full_id(session_factory, caplog):
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="Nội dung bí mật"), Done()]])
    with caplog.at_level(logging.INFO, logger="chatbot.turn"):
        await run(pipeline(session_factory, llm), sid, "hỏi gì đó")
    line = next(r.getMessage() for r in caplog.records if r.name == "chatbot.turn")
    data = json.loads(line)
    assert len(data["session_ref"]) == 8 and str(sid) not in caplog.text
    assert data["outcome"] == "ok" and "latency_ms" in data and "first_token_ms" in data
    assert "Nội dung bí mật" not in caplog.text and "hỏi gì đó" not in caplog.text
    assert data["tools"] == []


def test_sse_event_encoding():
    e = SSEEvent(event="token", data={"text": "Chào ạ"})
    assert e.encode() == 'event: token\ndata: {"text": "Chào ạ"}\n\n'


async def test_unexpected_error_yields_internal_error(session_factory):
    sid = await new_session(session_factory)

    class Weird(FakeProvider):
        async def chat_stream(self, messages, tools=None, **kw):
            raise ValueError("bug")
            yield  # pragma: no cover

    events = await run(pipeline(session_factory, Weird()), sid)
    assert names(events) == ["error"] and events[0].data["code"] == "internal_error"
    assert "bug" not in json.dumps(events[0].data)


async def test_on_chunks_receives_the_retrieved_chunks(session_factory, monkeypatch):
    retrieved = [
        Chunk(
            id=1,
            title="Vận chuyển",
            content="Miễn phí từ 5.000.000đ",
            source_type="policy",
            score=0.9,
        )
    ]

    async def fake_search(*args, **kwargs):
        return retrieved

    monkeypatch.setattr("app.modules.chatbot.pipeline.hybrid_search", fake_search)
    seen: list[list[Chunk]] = []
    sid = await new_session(session_factory)
    llm = RecordingLLM([[TextDelta(text="ok"), Done()]])
    pipe = pipeline(session_factory, llm)
    pipe.on_chunks = seen.append

    await run(pipe, sid, "phí vận chuyển?")

    assert seen == [retrieved]


async def test_on_chunks_gets_an_empty_list_when_retrieval_fails(session_factory, monkeypatch):
    async def broken_search(*args, **kwargs):
        raise RuntimeError("embedding down")

    monkeypatch.setattr("app.modules.chatbot.pipeline.hybrid_search", broken_search)
    seen: list[list[Chunk]] = []
    sid = await new_session(session_factory)
    pipe = pipeline(session_factory, RecordingLLM([[TextDelta(text="ok"), Done()]]))
    pipe.on_chunks = seen.append

    await run(pipe, sid, "xin chào")

    assert seen == [[]]
