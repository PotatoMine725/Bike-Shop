import asyncio
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import AsyncExitStack

import httpx

from .types import (
    ChatResponse,
    Done,
    Message,
    ProviderConfig,
    StreamEvent,
    TextDelta,
    ToolCalls,
    ToolSpec,
)


class LLMError(Exception):
    """`retryable` = the provider is temporarily unavailable (429, 5xx, network):
    worth retrying, and worth falling back to another provider."""

    def __init__(
        self, message: str, status_code: int | None = None, *, retryable: bool = False
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


MAX_RETRY_AFTER = 30.0  # never sleep longer than this inside a request
RETRY_STATUSES = {429, 500, 502, 503, 504}


class LLMProvider(ABC):
    """What the rest of the app depends on. Never import a concrete adapter elsewhere."""

    @abstractmethod
    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse: ...

    async def chat_stream(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> AsyncIterator[StreamEvent]:
        """Yield `TextDelta`s, then at most one `ToolCalls`, then exactly one `Done`.

        `ToolCalls` only comes right before `Done`, so a failure can never happen between
        them. Default: one non-streaming `chat()` replayed as events; adapters override it."""
        res = await self.chat(messages, tools, temperature=temperature, max_tokens=max_tokens)
        if res.message.content:
            yield TextDelta(text=res.message.content)
        if res.message.tool_calls:
            yield ToolCalls(calls=res.message.tool_calls)
        yield Done(usage=res.usage, finish_reason=res.finish_reason)

    @abstractmethod
    async def embed(self, texts: Sequence[str]) -> list[list[float]]: ...

    async def aclose(self) -> None:  # noqa: B027 - optional hook, default does nothing
        """Release network resources. Call from the app lifespan shutdown."""


class HTTPProvider(LLMProvider):
    """Shared plumbing for adapters that talk JSON over HTTP."""

    max_batch = 64  # max texts per embedding request

    def __init__(
        self,
        config: ProviderConfig,
        client: httpx.AsyncClient | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.config = config
        self._client = client or httpx.AsyncClient(timeout=config.timeout)
        self._sleep = sleep

    def _headers(self) -> dict[str, str]:
        return {}

    async def _post(self, path: str, payload: dict) -> dict:
        url = f"{self.config.base_url.rstrip('/')}{path}"
        attempt = 0
        while True:
            try:
                return await self._post_once(url, payload)
            except LLMError as exc:
                if not exc.retryable or attempt >= self.config.max_retries:
                    raise
                await self._sleep(self._delay(attempt, exc))
                attempt += 1

    async def _post_once(self, url: str, payload: dict) -> dict:
        try:
            res = await self._client.post(url, json=payload, headers=self._headers())
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM request failed: {exc}", retryable=True) from exc
        if res.status_code >= 400:
            err = LLMError(
                f"LLM error {res.status_code}: {_error_text(res)}",
                res.status_code,
                retryable=res.status_code in RETRY_STATUSES,
            )
            err.retry_after = _retry_after(res)
            raise err
        try:
            return res.json()
        except ValueError as exc:
            raise LLMError(f"LLM returned a non-JSON response: {res.text[:200]}") from exc

    async def _stream_lines(self, path: str, payload: dict) -> AsyncIterator[str]:
        """POST and yield the payload of each SSE `data:` line, and the literal `[DONE]` marker
        if the provider sends one (so adapters can tell a finished stream from a cut one).

        Failures are `LLMError`s: 429/5xx/network/timeouts are retryable. The first-event
        deadline starts before the response headers and is not extended by keepalive or
        comment lines; only a data line starts the idle window."""
        url = f"{self.config.base_url.rstrip('/')}{path}"
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.config.first_event_timeout
        try:
            async with AsyncExitStack() as stack:
                try:
                    res = await asyncio.wait_for(
                        stack.enter_async_context(
                            self._client.stream("POST", url, json=payload, headers=self._headers())
                        ),
                        self.config.first_event_timeout,
                    )
                except TimeoutError as exc:
                    raise LLMError("LLM did not answer in time", retryable=True) from exc
                if res.status_code >= 300:  # errors, and redirects (never followed)
                    await res.aread()
                    err = LLMError(
                        f"LLM error {res.status_code}: {_error_text(res)}",
                        res.status_code,
                        retryable=res.status_code in RETRY_STATUSES,
                    )
                    err.retry_after = _retry_after(res)
                    raise err
                lines = res.aiter_lines().__aiter__()
                while True:
                    try:
                        line = await asyncio.wait_for(
                            lines.__anext__(), max(deadline - loop.time(), 0.001)
                        )
                    except StopAsyncIteration:
                        return
                    except TimeoutError as exc:
                        raise LLMError("LLM stream timed out", retryable=True) from exc
                    if not line.startswith("data:"):
                        continue  # comments and keepalives do not count as progress
                    deadline = loop.time() + self.config.idle_timeout
                    data = line[5:].strip()
                    if data == "[DONE]":
                        yield data
                        return
                    if data:
                        yield data
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM request failed: {exc}", retryable=True) from exc

    async def _retrying_stream(
        self, make: Callable[[], AsyncIterator[StreamEvent]]
    ) -> AsyncIterator[StreamEvent]:
        """Run `make()`; retry a retryable failure only while nothing has been yielded yet."""
        attempt = 0
        while True:
            started = False
            try:
                async for event in make():
                    if isinstance(event, TextDelta | ToolCalls):
                        started = True  # the consumer has seen output: no retry from here
                    yield event
                return
            except LLMError as exc:
                if started or not exc.retryable or attempt >= self.config.max_retries:
                    raise
                await self._sleep(self._delay(attempt, exc))
                attempt += 1

    def _delay(self, attempt: int, exc: LLMError) -> float:
        hinted = getattr(exc, "retry_after", None)
        if hinted is not None:
            return min(hinted, MAX_RETRY_AFTER)
        return self.config.retry_base_delay * 2**attempt

    def _check_embeddings(self, vectors: list[list[float]], expected: int) -> list[list[float]]:
        if len(vectors) != expected:
            raise LLMError(f"Expected {expected} embeddings, got {len(vectors)}")
        want = self.config.dimensions
        for vec in vectors:
            if want and len(vec) != want:
                raise LLMError(
                    f"Embedding dimension {len(vec)} != EMBED_DIMENSIONS {want}; "
                    "the model must match the pgvector column size"
                )
        return vectors

    async def aclose(self) -> None:
        await self._client.aclose()


def batched(texts: Sequence[str], size: int) -> list[list[str]]:
    return [list(texts[i : i + size]) for i in range(0, len(texts), size)]


def _retry_after(res: httpx.Response) -> float | None:
    try:
        return max(0.0, float(res.headers["Retry-After"]))
    except (KeyError, ValueError):
        return None


def _error_text(res: httpx.Response) -> str:
    try:
        body = res.json()
    except ValueError:
        return res.text[:300]
    err = body.get("error", body) if isinstance(body, dict) else body
    if isinstance(err, dict):
        return str(err.get("message", err))[:300]
    return str(err)[:300]
