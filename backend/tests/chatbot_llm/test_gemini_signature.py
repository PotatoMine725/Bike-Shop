"""CHAT-090 / CHAT-096 / CHAT-153: Gemini 3.x `thoughtSignature` round trip and the dummy value."""

import logging

from app.modules.chatbot.llm.gemini import GeminiProvider
from app.modules.chatbot.llm.types import Message, ProviderConfig, TextDelta, ToolCall, ToolCalls

from .conftest import Recorder
from .stream_helpers import sse, sse_response, stream_client

DUMMY = "skip_thought_signature_validator"  # spelled out on purpose: Google's documented value
CFG = ProviderConfig(
    model="gemini-flash",
    base_url="https://gem.example.com/v1beta",
    api_key="gk",
    max_retries=0,
)
OTHER_CFG = CFG.model_copy(update={"model": "gemini-other"})


def fc(name: str, args: dict, sig: str | None = None) -> dict:
    """A response part. `thoughtSignature` is a sibling of `functionCall`, not inside it."""
    part: dict = {"functionCall": {"name": name, "args": args}}
    if sig is not None:
        part["thoughtSignature"] = sig
    return part


def reply(*parts: dict, finish: str | None = "STOP") -> dict:
    cand: dict = {"content": {"role": "model", "parts": list(parts)}}
    if finish:
        cand["finishReason"] = finish
    return {"candidates": [cand]}


def history_with(calls: list[ToolCall]) -> list[Message]:
    return [
        Message(role="user", content="giá và tồn kho xe 7?"),
        Message(role="assistant", tool_calls=calls),
        *[
            Message(role="tool", tool_call_id=c.id, name=c.name, content='{"ok": true}')
            for c in calls
        ],
    ]


async def parse_chat(cfg: ProviderConfig, make_client, *parts: dict) -> list[ToolCall]:
    rec = Recorder(reply(*parts))
    res = await GeminiProvider(cfg, client=make_client(rec)).chat(
        [Message(role="user", content="x")]
    )
    return res.message.tool_calls


async def sent_model_parts(calls: list[ToolCall], make_client, cfg: ProviderConfig = CFG) -> list:
    rec = Recorder(reply({"text": "ok"}))
    await GeminiProvider(cfg, client=make_client(rec)).chat(history_with(calls))
    return rec.payload["contents"][1]["parts"]


async def test_chat_returns_signature_back_verbatim_on_the_first_call(make_client):
    sig = "Cm8BjzM+/Zq=="  # base64 shaped on purpose
    calls = await parse_chat(
        CFG,
        make_client,
        fc("check_stock", {"product_id": 7}, sig),
        fc("get_price", {"product_id": 7}),
    )
    assert calls[0].thought_signature and calls[1].thought_signature is None

    parts = await sent_model_parts(calls, make_client)

    assert parts == [
        {
            "functionCall": {"name": "check_stock", "args": {"product_id": 7}},
            "thoughtSignature": sig,
        },
        {"functionCall": {"name": "get_price", "args": {"product_id": 7}}},
    ]


async def test_signature_nested_inside_function_call_is_not_read(make_client):
    nested = {
        "functionCall": {"name": "check_stock", "args": {}, "thoughtSignature": "wrong-place"}
    }
    calls = await parse_chat(CFG, make_client, nested)
    assert calls[0].thought_signature is None


async def test_empty_signature_counts_as_missing(make_client):
    calls = await parse_chat(CFG, make_client, fc("check_stock", {}, ""))
    assert calls[0].thought_signature is None


async def test_unsigned_first_call_gets_the_dummy_and_later_calls_are_left_alone(make_client):
    calls = [
        ToolCall(id="a", name="check_stock", arguments={"product_id": 7}),
        ToolCall(id="b", name="get_price", arguments={"product_id": 7}),
    ]
    parts = await sent_model_parts(calls, make_client)

    assert parts == [
        {
            "functionCall": {"name": "check_stock", "args": {"product_id": 7}},
            "thoughtSignature": DUMMY,
        },
        {"functionCall": {"name": "get_price", "args": {"product_id": 7}}},
    ]


async def test_tool_messages_stay_structured_one_per_result(make_client):
    rec = Recorder(reply({"text": "ok"}))
    calls = [ToolCall(id="a", name="check_stock", arguments={})]
    await GeminiProvider(CFG, client=make_client(rec)).chat(history_with(calls))
    assert rec.payload["contents"][2] == {
        "role": "user",
        "parts": [{"functionResponse": {"name": "check_stock", "response": {"ok": True}}}],
    }


async def test_signature_made_by_another_gemini_model_is_replaced_by_the_dummy(make_client):
    foreign = await parse_chat(OTHER_CFG, make_client, fc("check_stock", {}, "sig-from-other"))
    assert foreign[0].thought_signature

    parts = await sent_model_parts(foreign, make_client, CFG)

    assert parts[0]["thoughtSignature"] == DUMMY


async def test_a_signed_history_is_sent_without_dummy_or_warning(make_client, caplog):
    calls = await parse_chat(CFG, make_client, fc("check_stock", {}, "sig-1"))
    with caplog.at_level(logging.WARNING):
        parts = await sent_model_parts(calls, make_client)
    assert parts[0]["thoughtSignature"] == "sig-1"
    assert not caplog.records


async def test_dummy_is_logged_once_per_step_without_tool_data(make_client, caplog):
    secret = "customer-order-ABC123"
    calls = [ToolCall(id="a", name="get_order_status", arguments={"order_code": secret})]
    with caplog.at_level(logging.WARNING):
        await sent_model_parts(calls, make_client)

    assert len(caplog.records) == 1
    text = caplog.records[0].getMessage()
    assert "missing_signature" in text and "gemini-flash" in text
    assert secret not in text and "get_order_status" not in text


async def test_signature_on_a_text_part_is_ignored(make_client):
    rec = Recorder(reply({"text": "Chào", "thoughtSignature": "text-sig"}))
    res = await GeminiProvider(CFG, client=make_client(rec)).chat(
        [Message(role="user", content="x")]
    )
    assert res.message.content == "Chào" and res.message.tool_calls == []


async def test_stream_keeps_signature_of_first_call_and_not_of_later_chunks(make_client):
    body = sse(
        reply(fc("check_stock", {"product_id": 7}, "sig-1"), finish=None),
        reply(fc("get_price", {"product_id": 7})),
    )
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))

    events = [e async for e in provider.chat_stream([Message(role="user", content="x")])]

    calls = next(e for e in events if isinstance(e, ToolCalls)).calls
    assert calls[0].thought_signature and calls[1].thought_signature is None
    # and it comes back verbatim
    assert (await sent_model_parts(calls, make_client))[0]["thoughtSignature"] == "sig-1"


async def test_stream_empty_text_part_with_signature_makes_no_text_and_no_call_signature():
    body = sse(
        reply({"text": "", "thoughtSignature": "empty-part-sig"}, fc("check_stock", {})),
    )
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))

    events = [e async for e in provider.chat_stream([Message(role="user", content="x")])]

    assert not [e for e in events if isinstance(e, TextDelta)]
    calls = next(e for e in events if isinstance(e, ToolCalls)).calls
    assert calls[0].thought_signature is None
