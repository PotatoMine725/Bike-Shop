import pytest

from app.modules.chatbot.llm.base import LLMError, LLMProvider
from app.modules.chatbot.llm.fallback import FallbackProvider
from app.modules.chatbot.llm.types import ChatResponse, Message

MSG = [Message(role="user", content="hi")]


class Scripted(LLMProvider):
    """Test double for the LLMProvider interface."""

    def __init__(self, name: str, error: LLMError | None = None) -> None:
        self.name = name
        self.error = error
        self.chat_calls = 0
        self.embed_calls = 0
        self.closed = False

    async def chat(self, messages, tools=None, *, temperature=None, max_tokens=None):
        self.chat_calls += 1
        if self.error:
            raise self.error
        return ChatResponse(message=Message(role="assistant", content=self.name))

    async def embed(self, texts):
        self.embed_calls += 1
        if self.error:
            raise self.error
        return [[0.0] for _ in texts]

    async def aclose(self) -> None:
        self.closed = True


RETRYABLE = LLMError("quota", 429, retryable=True)


async def test_uses_primary_when_it_works():
    primary, fallback = Scripted("primary"), Scripted("fallback")
    res = await FallbackProvider(primary, fallback).chat(MSG)
    assert res.message.content == "primary"
    assert fallback.chat_calls == 0


async def test_switches_to_fallback_on_retryable_error():
    primary, fallback = Scripted("primary", RETRYABLE), Scripted("fallback")
    res = await FallbackProvider(primary, fallback).chat(MSG)
    assert res.message.content == "fallback"
    assert primary.chat_calls == 1


async def test_does_not_fall_back_on_non_retryable_error():
    primary = Scripted("primary", LLMError("bad request", 400))
    fallback = Scripted("fallback")
    with pytest.raises(LLMError, match="bad request"):
        await FallbackProvider(primary, fallback).chat(MSG)
    assert fallback.chat_calls == 0


async def test_raises_fallback_error_chained_from_primary_when_both_fail():
    primary = Scripted("primary", RETRYABLE)
    fallback = Scripted("fallback", LLMError("down", 503, retryable=True))
    with pytest.raises(LLMError, match="down") as exc:
        await FallbackProvider(primary, fallback).chat(MSG)
    assert exc.value.__cause__ is RETRYABLE


async def test_embed_never_falls_back():
    # vectors from different models are not comparable, so mixing them corrupts the index
    primary, fallback = Scripted("primary", RETRYABLE), Scripted("fallback")
    with pytest.raises(LLMError):
        await FallbackProvider(primary, fallback).embed(["a"])
    assert fallback.embed_calls == 0


async def test_aclose_closes_both():
    primary, fallback = Scripted("p"), Scripted("f")
    await FallbackProvider(primary, fallback).aclose()
    assert primary.closed and fallback.closed
