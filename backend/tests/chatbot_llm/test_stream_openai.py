import json

import httpx
import pytest

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.openai_compat import OpenAICompatibleProvider
from app.modules.chatbot.llm.types import (
    Done,
    Message,
    ProviderConfig,
    TextDelta,
    ToolCall,
    ToolCalls,
)

from .stream_helpers import Hanging, sse, sse_response, stream_client

CFG = ProviderConfig(
    model="m",
    base_url="http://llm.test/v1",
    api_key="k",
    max_retries=2,
    retry_base_delay=0.0,
    first_event_timeout=0.2,
    idle_timeout=0.2,
)
NO_RETRY = CFG.model_copy(update={"max_retries": 0})
USER = [Message(role="user", content="hi")]


def delta(content=None, tool_calls=None, finish=None):
    d = {}
    if content is not None:
        d["content"] = content
    if tool_calls is not None:
        d["tool_calls"] = tool_calls
    return {"choices": [{"delta": d, "finish_reason": finish}]}


async def run(provider, messages=USER, tools=None):
    return [e async for e in provider.chat_stream(messages, tools)]


async def test_text_deltas_then_done_with_usage():
    body = sse(
        delta("Xin "),
        delta("chào"),
        delta(finish="stop"),
        {"choices": [], "usage": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5}},
        "[DONE]",
    )
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["payload"] = json.loads(request.content)
        seen["auth"] = request.headers["authorization"]
        return sse_response(body)

    events = await run(OpenAICompatibleProvider(CFG, client=stream_client(handler)))
    assert events[:2] == [TextDelta(text="Xin "), TextDelta(text="chào")]
    done = events[-1]
    assert isinstance(done, Done)
    assert done.usage.total_tokens == 5
    assert done.finish_reason == "stop"
    assert seen["payload"]["stream"] is True
    assert seen["payload"]["stream_options"] == {"include_usage": True}
    assert seen["auth"] == "Bearer k"


async def test_tool_call_arguments_split_across_chunks_are_assembled():
    body = sse(
        delta(tool_calls=[{"index": 0, "id": "c1", "function": {"name": "check_stock"}}]),
        delta(tool_calls=[{"index": 0, "function": {"arguments": '{"product_'}}]),
        delta(tool_calls=[{"index": 0, "function": {"arguments": 'id": 7}'}}]),
        delta(finish="tool_calls"),
        "[DONE]",
    )
    provider = OpenAICompatibleProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    events = await run(provider)
    assert events[0] == ToolCalls(
        calls=[ToolCall(id="c1", name="check_stock", arguments={"product_id": 7})]
    )
    assert isinstance(events[1], Done)
    assert events[1].finish_reason == "tool_calls"


async def test_tool_calls_event_comes_right_before_done():
    body = sse(
        delta("Để mình kiểm tra. "),
        delta(tool_calls=[{"index": 0, "id": "c1", "function": {"name": "t", "arguments": "{}"}}]),
        delta(finish="tool_calls"),
        "[DONE]",
    )
    provider = OpenAICompatibleProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    events = await run(provider)
    assert [type(e) for e in events] == [TextDelta, ToolCalls, Done]


async def test_429_before_first_delta_is_retried_then_succeeds():
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(429, json={"error": {"message": "slow down"}})
        return sse_response(sse(delta("ok"), "[DONE]"))

    events = await run(OpenAICompatibleProvider(CFG, client=stream_client(handler)))
    assert events[0] == TextDelta(text="ok")
    assert calls == 2


async def test_error_after_first_delta_is_raised_not_retried():
    calls = 0

    class Broken(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield sse(delta("half"))
            raise httpx.ReadError("connection reset")

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, stream=Broken())

    provider = OpenAICompatibleProvider(CFG, client=stream_client(handler))
    seen = []
    with pytest.raises(LLMError) as err:
        async for event in provider.chat_stream(USER):
            seen.append(event)
    assert seen == [TextDelta(text="half")]
    assert err.value.retryable
    assert calls == 1


async def test_stalled_stream_raises_retryable_timeout():
    cfg = CFG.model_copy(update={"max_retries": 0, "first_event_timeout": 0.05})
    provider = OpenAICompatibleProvider(
        cfg, client=stream_client(lambda r: httpx.Response(200, stream=Hanging()))
    )
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert err.value.retryable
    assert "timed out" in str(err.value)


async def test_non_retryable_http_error_raises_immediately():
    calls = 0

    def handler(request):
        nonlocal calls
        calls += 1
        return httpx.Response(400, json={"error": {"message": "bad"}})

    provider = OpenAICompatibleProvider(CFG, client=stream_client(handler))
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert not err.value.retryable
    assert err.value.status_code == 400
    assert calls == 1  # never retried


async def test_stream_cut_before_completion_is_a_retryable_error():
    body = sse(delta("Xin "))  # no finish_reason and no [DONE]: the connection just ended
    provider = OpenAICompatibleProvider(
        CFG.model_copy(update={"max_retries": 0}),
        client=stream_client(lambda r: sse_response(body)),
    )
    seen = []
    with pytest.raises(LLMError) as err:
        async for event in provider.chat_stream(USER):
            seen.append(event)
    assert err.value.retryable and "complete" in str(err.value)
    assert Done not in {type(e) for e in seen}


async def test_done_marker_alone_completes_the_stream():
    body = sse(delta("ok"), "[DONE]")
    provider = OpenAICompatibleProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    assert [type(e) for e in await run(provider)] == [TextDelta, Done]


async def test_error_object_in_a_200_frame_raises_instead_of_empty_answer():
    body = sse({"error": {"message": "overloaded", "code": 503}}, "[DONE]")
    provider = OpenAICompatibleProvider(
        CFG.model_copy(update={"max_retries": 0}),
        client=stream_client(lambda r: sse_response(body)),
    )
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert err.value.retryable and err.value.status_code == 503 and "overloaded" in str(err.value)
    body = sse({"error": {"message": "bad key", "code": 401}})
    provider = OpenAICompatibleProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert not err.value.retryable


async def test_keepalive_lines_do_not_extend_the_idle_deadline():
    class Chatty(httpx.AsyncByteStream):
        async def __aiter__(self):
            import asyncio

            for _ in range(100):  # a comment every 20 ms, but never any data
                yield b": keepalive\n\n"
                await asyncio.sleep(0.02)

    provider = OpenAICompatibleProvider(
        CFG.model_copy(update={"max_retries": 0, "first_event_timeout": 0.1}),
        client=stream_client(lambda r: httpx.Response(200, stream=Chatty())),
    )
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert err.value.retryable and "timed out" in str(err.value)


async def test_slow_response_headers_hit_the_first_event_timeout():
    import asyncio

    async def slow(request):
        await asyncio.sleep(1)
        return sse_response(sse(delta("late", finish="stop")))

    provider = OpenAICompatibleProvider(
        CFG.model_copy(update={"max_retries": 0, "first_event_timeout": 0.05}),
        client=httpx.AsyncClient(transport=httpx.MockTransport(slow)),
    )
    with pytest.raises(LLMError) as err:
        await asyncio.wait_for(run(provider), 0.5)
    assert err.value.retryable


async def test_redirect_is_an_error_not_an_empty_answer():
    provider = OpenAICompatibleProvider(
        CFG,
        client=stream_client(lambda r: httpx.Response(301, headers={"Location": "http://x/y"})),
    )
    with pytest.raises(LLMError) as err:
        await run(provider)
    assert err.value.status_code == 301 and not err.value.retryable


async def test_refusal_text_is_streamed():
    body = sse(
        {"choices": [{"delta": {"refusal": "Mình không thể giúp."}, "finish_reason": "stop"}]}
    )
    provider = OpenAICompatibleProvider(CFG, client=stream_client(lambda r: sse_response(body)))
    events = await run(provider)
    assert events[0] == TextDelta(text="Mình không thể giúp.")


async def test_error_after_tool_calls_event_is_not_retried():
    calls = 0

    class Seen(OpenAICompatibleProvider):
        async def _stream_events(self, payload):
            nonlocal calls
            calls += 1
            yield ToolCalls(calls=[ToolCall(id="c", name="t", arguments={})])
            raise LLMError("reset", retryable=True)

    provider = Seen(CFG, client=stream_client(lambda r: sse_response(b"")))
    with pytest.raises(LLMError):
        await run(provider)
    assert calls == 1
