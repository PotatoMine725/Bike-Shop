from collections.abc import AsyncIterator

import pytest

from app.modules.chatbot.llm.base import HTTPProvider, LLMError
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.types import (
    Done,
    Message,
    ProviderConfig,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCalls,
    Usage,
)


async def collect(stream: AsyncIterator[StreamEvent]) -> list[StreamEvent]:
    return [event async for event in stream]


async def test_fake_default_stream_ends_with_done():
    events = await collect(FakeProvider().chat_stream([Message(role="user", content="xin chào")]))
    assert events[0] == TextDelta(text="[fake] xin chào")
    assert isinstance(events[-1], Done)
    assert len(events) == 2


async def test_fake_script_replays_events_in_order():
    call = ToolCall(id="c1", name="search_products", arguments={"query": "xe"})
    script = [
        [ToolCalls(calls=[call]), Done()],
        [TextDelta(text="Có "), TextDelta(text="2 mẫu"), Done(usage=Usage(total_tokens=5))],
    ]
    fake = FakeProvider(script=script)
    first = await collect(fake.chat_stream([Message(role="user", content="q")]))
    second = await collect(fake.chat_stream([Message(role="user", content="q")]))
    assert first == script[0]
    assert second == script[1]


async def test_fake_script_raises_exception_item():
    boom = LLMError("down", 503, retryable=True)
    fake = FakeProvider(script=[[TextDelta(text="a"), boom]])
    seen: list[StreamEvent] = []
    with pytest.raises(LLMError) as err:
        async for event in fake.chat_stream([Message(role="user", content="q")]):
            seen.append(event)
    assert seen == [TextDelta(text="a")]
    assert err.value is boom


class _Probe(HTTPProvider):
    async def chat(self, messages, tools=None, *, temperature=None, max_tokens=None):
        raise NotImplementedError

    async def embed(self, texts):
        raise NotImplementedError


def _probe(sleeps: list[float]) -> _Probe:
    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    cfg = ProviderConfig(model="m", base_url="http://x", max_retries=2, retry_base_delay=0.5)
    return _Probe(cfg, sleep=fake_sleep)


async def test_retrying_stream_retries_before_first_text_delta():
    sleeps: list[float] = []
    provider = _probe(sleeps)
    attempts = 0

    async def make() -> AsyncIterator[StreamEvent]:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise LLMError("busy", 429, retryable=True)
        yield TextDelta(text="ok")
        yield Done()

    events = await collect(provider._retrying_stream(make))
    assert events == [TextDelta(text="ok"), Done()]
    assert attempts == 2
    assert sleeps == [0.5]


async def test_retrying_stream_does_not_retry_after_text_delta():
    provider = _probe([])
    attempts = 0

    async def make() -> AsyncIterator[StreamEvent]:
        nonlocal attempts
        attempts += 1
        yield TextDelta(text="half")
        raise LLMError("cut", retryable=True)

    seen: list[StreamEvent] = []
    with pytest.raises(LLMError):
        async for event in provider._retrying_stream(make):
            seen.append(event)
    assert attempts == 1
    assert seen == [TextDelta(text="half")]


async def test_retrying_stream_gives_up_after_max_retries():
    provider = _probe([])
    attempts = 0

    async def make() -> AsyncIterator[StreamEvent]:
        nonlocal attempts
        attempts += 1
        raise LLMError("busy", 503, retryable=True)
        yield  # pragma: no cover

    with pytest.raises(LLMError):
        await collect(provider._retrying_stream(make))
    assert attempts == 3  # first try + max_retries


async def test_default_chat_stream_wraps_chat():
    class Plain(FakeProvider):
        chat_stream = FakeProvider.__mro__[1].chat_stream  # LLMProvider default

    events = await collect(Plain().chat_stream([Message(role="user", content="hi")]))
    assert events[0] == TextDelta(text="[fake] hi")
    assert isinstance(events[-1], Done)
