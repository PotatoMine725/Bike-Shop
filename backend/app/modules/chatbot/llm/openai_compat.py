"""Adapter for any OpenAI-compatible API: OpenAI, Groq, Cerebras, OpenRouter, GitHub Models..."""

import json
from collections.abc import Sequence

from .base import HTTPProvider, LLMError, batched
from .types import ChatResponse, Message, ToolCall, ToolSpec, Usage


class OpenAICompatibleProvider(HTTPProvider):
    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.config.api_key}"} if self.config.api_key else {}

    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse:
        payload: dict = {
            "model": self.config.model,
            "messages": [_message_to_wire(m) for m in messages],
        }
        if tools:
            payload["tools"] = [
                {
                    "type": "function",
                    "function": {
                        "name": t.name,
                        "description": t.description,
                        "parameters": t.parameters,
                    },
                }
                for t in tools
            ]
        if temperature is not None:
            payload["temperature"] = temperature
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens

        data = await self._post("/chat/completions", payload)
        try:
            choice = data["choices"][0]
            msg = choice["message"]
            calls = [
                ToolCall(
                    id=c["id"],
                    name=c["function"]["name"],
                    arguments=json.loads(c["function"].get("arguments") or "{}"),
                )
                for c in msg.get("tool_calls") or []
            ]
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise LLMError(f"Unexpected chat response: {str(data)[:300]}") from exc
        usage = data.get("usage") or {}
        return ChatResponse(
            message=Message(role="assistant", content=msg.get("content") or "", tool_calls=calls),
            usage=Usage(
                prompt_tokens=usage.get("prompt_tokens", 0),
                completion_tokens=usage.get("completion_tokens", 0),
                total_tokens=usage.get("total_tokens", 0),
            ),
            finish_reason=choice.get("finish_reason") or "stop",
        )

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for batch in batched(texts, self.max_batch):
            payload: dict = {"model": self.config.model, "input": batch}
            if self.config.dimensions and self.config.send_dimensions:
                payload["dimensions"] = self.config.dimensions
            data = await self._post("/embeddings", payload)
            try:
                rows = sorted(data["data"], key=lambda r: r.get("index", 0))
                got = [r["embedding"] for r in rows]
            except (KeyError, TypeError) as exc:
                raise LLMError(f"Unexpected embedding response: {str(data)[:300]}") from exc
            vectors += self._check_embeddings(got, len(batch))
        return vectors


def _message_to_wire(m: Message) -> dict:
    if m.role == "tool":
        return {"role": "tool", "tool_call_id": m.tool_call_id, "content": m.content}
    wire: dict = {"role": m.role, "content": m.content}
    if m.tool_calls:
        wire["tool_calls"] = [
            {
                "id": c.id,
                "type": "function",
                "function": {
                    "name": c.name,
                    "arguments": json.dumps(c.arguments, ensure_ascii=False),
                },
            }
            for c in m.tool_calls
        ]
        if not m.content:
            wire["content"] = None
    return wire
