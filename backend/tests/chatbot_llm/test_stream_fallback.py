import pytest

from app.core.config import Settings
from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.factory import create_chat_provider, create_embedding_provider
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.fallback import FallbackProvider
from app.modules.chatbot.llm.types import (
    Done,
    Message,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCalls,
)

MSG = [Message(role="user", content="q")]
DOWN = LLMError("down", 503, retryable=True)


async def collect(provider: FallbackProvider) -> list[StreamEvent]:
    return [event async for event in provider.chat_stream(MSG)]


async def test_falls_back_when_primary_fails_before_text():
    primary = FakeProvider(script=[[DOWN]])
    fallback = FakeProvider(script=[[TextDelta(text="ok"), Done()]])
    events = await collect(FallbackProvider(primary, fallback))
    assert events == [TextDelta(text="ok"), Done()]


async def test_no_fallback_after_text_delta():
    primary = FakeProvider(script=[[TextDelta(text="a"), DOWN]])
    fallback = FakeProvider(script=[])  # any call would raise AssertionError
    seen: list[StreamEvent] = []
    with pytest.raises(LLMError) as err:
        async for event in FallbackProvider(primary, fallback).chat_stream(MSG):
            seen.append(event)
    assert seen == [TextDelta(text="a")]
    assert err.value is DOWN


async def test_non_retryable_error_not_falling_back():
    bad = LLMError("bad key", 401, retryable=False)
    fallback = FakeProvider(script=[])
    with pytest.raises(LLMError) as err:
        await collect(FallbackProvider(FakeProvider(script=[[bad]]), fallback))
    assert err.value is bad


async def test_both_fail_raises_fallback_error_chained_to_primary():
    fb_err = LLMError("also down", 503, retryable=True)
    provider = FallbackProvider(FakeProvider(script=[[DOWN]]), FakeProvider(script=[[fb_err]]))
    with pytest.raises(LLMError) as err:
        await collect(provider)
    assert err.value is fb_err
    assert err.value.__cause__ is DOWN


def test_defaults_for_stream_timeouts():
    s = Settings(_env_file=None)
    assert s.chat_llm_first_event_timeout_s == 30
    assert s.chat_llm_idle_timeout_s == 20


def test_factory_passes_stream_timeouts():
    s = Settings(
        _env_file=None,
        llm_provider="gemini",
        llm_model="flash",
        llm_api_key="gk",
        llm_fallback_provider="groq",
        llm_fallback_model="m",
        llm_fallback_api_key="qk",
        chat_llm_first_event_timeout_s=11,
        chat_llm_idle_timeout_s=7,
    )
    p = create_chat_provider(s)
    assert isinstance(p, FallbackProvider)
    for inner in (p.primary, p.fallback):
        assert inner.config.first_event_timeout == 11
        assert inner.config.idle_timeout == 7


def test_embedding_provider_keeps_default_timeouts():
    e = create_embedding_provider(
        Settings(
            _env_file=None,
            embed_provider="gemini",
            embed_model="m",
            embed_api_key="k",
            chat_llm_first_event_timeout_s=11,
        )
    )
    assert e.config.idle_timeout == 20.0
    assert e.config.first_event_timeout == 30.0  # chat-only setting, never forwarded


async def test_no_fallback_after_tool_calls_event():
    call = ToolCall(id="c", name="search_products", arguments={})
    primary = FakeProvider(script=[[ToolCalls(calls=[call]), DOWN]])
    fallback = FakeProvider(script=[])  # a call would raise AssertionError: no second tool run
    seen: list[StreamEvent] = []
    with pytest.raises(LLMError):
        async for event in FallbackProvider(primary, fallback).chat_stream(MSG):
            seen.append(event)
    assert seen == [ToolCalls(calls=[call])]


def test_timeout_env_names_follow_the_spec(monkeypatch):
    monkeypatch.setenv("CHAT_LLM_FIRST_EVENT_TIMEOUT_S", "12")
    monkeypatch.setenv("CHAT_LLM_IDLE_TIMEOUT_S", "6")
    s = Settings(_env_file=None)
    assert (s.chat_llm_first_event_timeout_s, s.chat_llm_idle_timeout_s) == (12, 6)
