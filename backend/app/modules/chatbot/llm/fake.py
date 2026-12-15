"""Offline provider for dev and tests (default). Deterministic, needs no key or network."""

import hashlib
import math
from collections.abc import Sequence

from .base import LLMProvider
from .types import ChatResponse, Message, ToolSpec, Usage


class FakeProvider(LLMProvider):
    def __init__(self, dimensions: int = 1024) -> None:
        self.dimensions = dimensions

    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse:
        last = next((m.content for m in reversed(messages) if m.role == "user"), "")
        return ChatResponse(
            message=Message(role="assistant", content=f"[fake] {last}"),
            usage=Usage(),
        )

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._vector(t) for t in texts]

    def _vector(self, text: str) -> list[float]:
        raw: list[float] = []
        counter = 0
        while len(raw) < self.dimensions:
            digest = hashlib.sha256(f"{counter}:{text}".encode()).digest()
            raw += [(b - 127.5) / 127.5 for b in digest]
            counter += 1
        raw = raw[: self.dimensions]
        norm = math.sqrt(sum(x * x for x in raw)) or 1.0
        return [x / norm for x in raw]
