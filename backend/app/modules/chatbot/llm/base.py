from abc import ABC, abstractmethod
from collections.abc import Sequence

import httpx

from .types import ChatResponse, Message, ProviderConfig, ToolSpec


class LLMError(Exception):
    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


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

    @abstractmethod
    async def embed(self, texts: Sequence[str]) -> list[list[float]]: ...

    async def aclose(self) -> None:  # noqa: B027 - optional hook, default does nothing
        """Release network resources. Call from the app lifespan shutdown."""


class HTTPProvider(LLMProvider):
    """Shared plumbing for adapters that talk JSON over HTTP."""

    max_batch = 64  # max texts per embedding request

    def __init__(self, config: ProviderConfig, client: httpx.AsyncClient | None = None) -> None:
        self.config = config
        self._client = client or httpx.AsyncClient(timeout=config.timeout)

    def _headers(self) -> dict[str, str]:
        return {}

    async def _post(self, path: str, payload: dict) -> dict:
        url = f"{self.config.base_url.rstrip('/')}{path}"
        try:
            res = await self._client.post(url, json=payload, headers=self._headers())
        except httpx.HTTPError as exc:
            raise LLMError(f"LLM request failed: {exc}") from exc
        if res.status_code >= 400:
            raise LLMError(f"LLM error {res.status_code}: {_error_text(res)}", res.status_code)
        try:
            return res.json()
        except ValueError as exc:
            raise LLMError(f"LLM returned a non-JSON response: {res.text[:200]}") from exc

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


def _error_text(res: httpx.Response) -> str:
    try:
        body = res.json()
    except ValueError:
        return res.text[:300]
    err = body.get("error", body) if isinstance(body, dict) else body
    if isinstance(err, dict):
        return str(err.get("message", err))[:300]
    return str(err)[:300]
