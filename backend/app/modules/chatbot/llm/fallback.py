import logging
from collections.abc import AsyncIterator, Sequence

from .base import LLMError, LLMProvider
from .types import ChatResponse, Message, StreamEvent, TextDelta, ToolCalls, ToolSpec

log = logging.getLogger(__name__)


class FallbackProvider(LLMProvider):
    """Chat goes to `primary`; if it is temporarily unavailable (after its own retries),
    the same request goes to `fallback`. Embeddings never fall back: vectors from
    different models are not comparable, so mixing them would corrupt the index."""

    def __init__(self, primary: LLMProvider, fallback: LLMProvider) -> None:
        self.primary = primary
        self.fallback = fallback

    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse:
        try:
            return await self.primary.chat(
                messages, tools, temperature=temperature, max_tokens=max_tokens
            )
        except LLMError as exc:
            if not exc.retryable:
                raise
            log.warning("Primary LLM unavailable (%s); using fallback provider", exc)
            try:
                return await self.fallback.chat(
                    messages, tools, temperature=temperature, max_tokens=max_tokens
                )
            except LLMError as fb_exc:
                raise fb_exc from exc

    async def chat_stream(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> AsyncIterator[StreamEvent]:
        """Fall back only while nothing has reached the consumer yet: once text or tool calls
        were yielded, switching model would splice two answers together (or run a tool twice),
        so the error propagates."""
        sent_output = False
        try:
            async for event in self.primary.chat_stream(
                messages, tools, temperature=temperature, max_tokens=max_tokens
            ):
                if isinstance(event, TextDelta | ToolCalls):
                    sent_output = True
                yield event
            return
        except LLMError as exc:
            if sent_output or not exc.retryable:
                raise
            log.warning("Primary LLM stream unavailable (%s); using fallback provider", exc)
            primary_exc = exc
        try:
            async for event in self.fallback.chat_stream(
                messages, tools, temperature=temperature, max_tokens=max_tokens
            ):
                yield event
        except LLMError as fb_exc:
            raise fb_exc from primary_exc

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return await self.primary.embed(texts)

    async def aclose(self) -> None:
        await self.primary.aclose()
        await self.fallback.aclose()
