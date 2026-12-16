"""Adapter for any OpenAI-compatible API: OpenAI, Groq, Cerebras, OpenRouter..."""

import json
from collections.abc import AsyncIterator, Sequence

from .base import RETRY_STATUSES, HTTPProvider, LLMError, batched
from .types import (
    ChatResponse,
    Done,
    Message,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCalls,
    ToolSpec,
    Usage,
)


class OpenAICompatibleProvider(HTTPProvider):
    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.config.api_key}"} if self.config.api_key else {}

    def _chat_payload(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None,
        temperature: float | None,
        max_tokens: int | None,
    ) -> dict:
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
        return payload

    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse:
        payload = self._chat_payload(messages, tools, temperature, max_tokens)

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

    async def chat_stream(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> AsyncIterator[StreamEvent]:
        payload = self._chat_payload(messages, tools, temperature, max_tokens)
        payload["stream"] = True
        payload["stream_options"] = {"include_usage": True}
        async for event in self._retrying_stream(lambda: self._stream_events(payload)):
            yield event

    async def _stream_events(self, payload: dict) -> AsyncIterator[StreamEvent]:
        pending: dict[int, dict[str, str]] = {}
        usage = Usage()
        finish = "stop"
        complete = False  # saw `[DONE]` or a finish_reason; EOF before that is a cut stream
        async for raw in self._stream_lines("/chat/completions", payload):
            if raw == "[DONE]":
                complete = True
                continue
            try:
                chunk = json.loads(raw)
            except ValueError as exc:
                raise LLMError(f"Unexpected stream chunk: {raw[:200]}") from exc
            if chunk.get("error"):
                raise _frame_error(chunk["error"])
            if chunk.get("usage"):
                u = chunk["usage"]
                usage = Usage(
                    prompt_tokens=u.get("prompt_tokens", 0),
                    completion_tokens=u.get("completion_tokens", 0),
                    total_tokens=u.get("total_tokens", 0),
                )
            for choice in chunk.get("choices") or []:
                delta = choice.get("delta") or {}
                if delta.get("content"):
                    yield TextDelta(text=delta["content"])
                if delta.get("refusal"):  # the model's own explanation of why it declined
                    yield TextDelta(text=delta["refusal"])
                for part in delta.get("tool_calls") or []:
                    slot = pending.setdefault(
                        part.get("index", 0), {"id": "", "name": "", "args": ""}
                    )
                    fn = part.get("function") or {}
                    slot["id"] = part.get("id") or slot["id"]
                    slot["name"] = fn.get("name") or slot["name"]
                    slot["args"] += fn.get("arguments") or ""
                if choice.get("finish_reason"):
                    finish = choice["finish_reason"]
                    complete = True
        if not complete:
            raise LLMError("LLM stream ended before it was complete", retryable=True)
        try:
            calls = [
                ToolCall(
                    id=slot["id"] or f"call_{index}",
                    name=slot["name"],
                    arguments=json.loads(slot["args"] or "{}"),
                )
                for index, slot in sorted(pending.items())
            ]
        except ValueError as exc:
            raise LLMError("Model returned invalid tool-call arguments") from exc
        if calls:
            yield ToolCalls(calls=calls)
        yield Done(usage=usage, finish_reason=finish)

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


def _frame_error(error: object) -> LLMError:
    """An error object inside a 200 SSE frame (some gateways report failures this way)."""
    info = error if isinstance(error, dict) else {"message": str(error)}
    code = info.get("code")
    status = code if isinstance(code, int) else None
    transient = status in RETRY_STATUSES or str(code) in {"rate_limit_exceeded", "server_error"}
    return LLMError(
        f"LLM stream error: {info.get('message', info)}", status, retryable=bool(transient)
    )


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
