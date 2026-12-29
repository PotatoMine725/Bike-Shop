import json

import httpx
import pytest

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.gemini import GeminiProvider
from app.modules.chatbot.llm.types import Done, Message, ProviderConfig, TextDelta, ToolCalls

from .stream_helpers import sse, sse_response, stream_client

CFG = ProviderConfig(
    model="gemini-flash",
    base_url="https://gem.example.com/v1beta",
    api_key="gk",
    max_retries=2,
    retry_base_delay=0.0,
    first_event_timeout=0.2,
    idle_timeout=0.2,
)
NO_RETRY = CFG.model_copy(update={"max_retries": 0})
USER = [Message(role="system", content="rules"), Message(role="user", content="hi")]


def chunk(*parts, finish=None, usage=None):
    cand = {"content": {"role": "model", "parts": list(parts)}}
    if finish:
        cand["finishReason"] = finish
    body = {"candidates": [cand]}
    if usage:
        body["usageMetadata"] = usage
    return body


async def run(provider, tools=None):
    return [e async for e in provider.chat_stream(USER, tools)]


async def test_text_chunks_become_text_deltas():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers["x-goog-api-key"]
        seen["payload"] = json.loads(request.content)
        return sse_response(
            sse(
                chunk({"text": "Xin "}),
                chunk(
                    {"text": "chào"},
                    finish="STOP",
                    usage={"promptTokenCount": 5, "candidatesTokenCount": 2, "totalTokenCount": 7},
                ),
            )
        )

    events = await run(GeminiProvider(CFG, client=stream_client(handler)))
    assert events[:2] == [TextDelta(text="Xin "), TextDelta(text="chào")]
    done = events[-1]
    assert isinstance(done, Done)
    assert done.usage.total_tokens == 7
    assert done.finish_reason == "stop"
    assert seen["url"].endswith("/models/gemini-flash:streamGenerateContent?alt=sse")
    assert seen["key"] == "gk"
    assert seen["payload"]["systemInstruction"]["parts"][0]["text"] == "rules"


async def test_function_call_becomes_single_tool_calls_event():
    body = sse(
        chunk({"functionCall": {"name": "check_stock", "args": {"product_id": 7}}}),
        chunk({"functionCall": {"name": "search_products", "args": {}}}, finish="STOP"),
    )
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    events = await run(provider)
    assert [type(e) for e in events] == [ToolCalls, Done]
    calls = events[0].calls
    assert [(c.name, c.arguments) for c in calls] == [
        ("check_stock", {"product_id": 7}),
        ("search_products", {}),
    ]
    assert len({c.id for c in calls}) == 2
    assert events[1].finish_reason == "tool_calls"


async def test_safety_block_raises_llmerror():
    body = sse(chunk({"text": ""}, finish="SAFETY"))
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert "SAFETY" in str(err.value)
    assert not err.value.retryable


async def test_prompt_blocked_without_candidates_raises():
    body = sse({"promptFeedback": {"blockReason": "OTHER"}})
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert "OTHER" in str(err.value)


async def test_503_before_first_delta_retried():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(503, json={"error": {"message": "overloaded"}})
        return sse_response(sse(chunk({"text": "ok"}, finish="STOP")))

    events = await run(GeminiProvider(CFG, client=stream_client(handler)))
    assert events[0] == TextDelta(text="ok")
    assert calls == 2


async def test_stream_cut_before_finish_reason_is_a_retryable_error():
    body = sse(chunk({"text": "Xin "}))  # never reports a finishReason
    provider = GeminiProvider(
        CFG.model_copy(update={"max_retries": 0}),
        client=stream_client(lambda r: sse_response(body)),
    )
    seen = []
    with pytest.raises(LLMError) as err:
        async for event in provider.chat_stream(USER):
            seen.append(event)
    assert err.value.retryable and seen == [TextDelta(text="Xin ")]


async def test_error_frame_raises_llm_error():
    body = sse({"error": {"code": 503, "message": "overloaded"}})
    provider = GeminiProvider(
        CFG.model_copy(update={"max_retries": 0}),
        client=stream_client(lambda r: sse_response(body)),
    )
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert err.value.retryable and err.value.status_code == 503


@pytest.mark.parametrize("args", ["text", [1, 2], 5])
async def test_non_object_function_args_become_llm_error(args):
    body = sse(chunk({"functionCall": {"name": "search_products", "args": args}}, finish="STOP"))
    provider = GeminiProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    with pytest.raises(LLMError):
        await run(provider)
