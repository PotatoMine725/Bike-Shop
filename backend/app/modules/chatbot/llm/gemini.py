"""Adapter for the Google Gemini REST API (generateContent / batchEmbedContents)."""

import json
import logging
import uuid
from collections.abc import AsyncIterator, Sequence
from typing import Any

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

log = logging.getLogger(__name__)

# Google's documented value for function calls that no Gemini model signed, e.g. a tool step
# written by a fallback provider (CHAT-096). Skips the check; Google warns quality can drop.
DUMMY_SIGNATURE = "skip_thought_signature_validator"

# JSON Schema keys that Gemini's OpenAPI-subset schema rejects.
_UNSUPPORTED_SCHEMA_KEYS = {"$schema", "additionalProperties", "default", "$defs", "title"}

_FINISH = {"STOP": "stop", "MAX_TOKENS": "length"}
_BLOCKED = {"SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY"}


def to_gemini_schema(schema: Any) -> Any:
    """Copy a JSON Schema for Gemini: inline local $refs, drop keys Gemini rejects."""
    defs = schema.get("$defs", {}) if isinstance(schema, dict) else {}
    return _convert(schema, defs, ())


def _convert(node: Any, defs: dict, stack: tuple[str, ...]) -> Any:
    if isinstance(node, list):
        return [_convert(v, defs, stack) for v in node]
    if not isinstance(node, dict):
        return node
    ref = node.get("$ref")
    if isinstance(ref, str) and ref.startswith("#/$defs/"):
        name = ref.removeprefix("#/$defs/")
        if name in stack:
            raise LLMError(f"Tool schema has a recursive $ref '{name}'; Gemini cannot express it")
        if name not in defs:
            raise LLMError(f"Tool schema references unknown definition '{name}'")
        return _convert(defs[name], defs, (*stack, name))
    out = {}
    for key, value in node.items():
        if key in _UNSUPPORTED_SCHEMA_KEYS:
            continue
        if key == "properties" and isinstance(value, dict):
            # keys here are user-defined field names, not schema keywords
            out[key] = {name: _convert(sub, defs, stack) for name, sub in value.items()}
        else:
            out[key] = _convert(value, defs, stack)
    return out


class GeminiProvider(HTTPProvider):
    max_batch = 100  # batchEmbedContents limit

    def _headers(self) -> dict[str, str]:
        return {"x-goog-api-key": self.config.api_key}

    def _chat_payload(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None,
        temperature: float | None,
        max_tokens: int | None,
    ) -> dict:
        system = [m.content for m in messages if m.role == "system"]
        payload: dict = {
            "contents": [
                _message_to_content(m, self.config.model) for m in messages if m.role != "system"
            ]
        }
        if system:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system)}]}
        if tools:
            payload["tools"] = [
                {
                    "functionDeclarations": [
                        {
                            "name": t.name,
                            "description": t.description,
                            "parameters": to_gemini_schema(t.parameters),
                        }
                        for t in tools
                    ]
                }
            ]
        gen: dict = {}
        if temperature is not None:
            gen["temperature"] = temperature
        if max_tokens is not None:
            gen["maxOutputTokens"] = max_tokens
        if gen:
            payload["generationConfig"] = gen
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

        data = await self._post(f"/models/{self.config.model}:generateContent", payload)
        candidates = data.get("candidates") or []
        if not candidates:
            reason = (data.get("promptFeedback") or {}).get("blockReason", "no candidates")
            raise LLMError(f"Gemini returned no answer: {reason}")
        cand = candidates[0]
        if cand.get("finishReason") in _BLOCKED:
            raise LLMError(f"Gemini blocked the answer: {cand['finishReason']}")
        parts = (cand.get("content") or {}).get("parts") or []
        text = "".join(p["text"] for p in parts if "text" in p)
        calls = [self._tool_call(p) for p in parts if "functionCall" in p]
        usage = data.get("usageMetadata") or {}
        finish = "tool_calls" if calls else _FINISH.get(cand.get("finishReason", "STOP"), "other")
        return ChatResponse(
            message=Message(role="assistant", content=text, tool_calls=calls),
            usage=Usage(
                prompt_tokens=usage.get("promptTokenCount", 0),
                completion_tokens=usage.get("candidatesTokenCount", 0),
                total_tokens=usage.get("totalTokenCount", 0),
            ),
            finish_reason=finish,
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
        path = f"/models/{self.config.model}:streamGenerateContent?alt=sse"
        async for event in self._retrying_stream(lambda: self._stream_events(path, payload)):
            yield event

    async def _stream_events(self, path: str, payload: dict) -> AsyncIterator[StreamEvent]:
        calls: list[ToolCall] = []
        usage = Usage()
        finish = "stop"
        complete = False  # a chunk carried a finishReason; EOF before that is a cut stream
        async for raw in self._stream_lines(path, payload):
            if raw == "[DONE]":
                continue
            try:
                data = json.loads(raw)
            except ValueError as exc:
                raise LLMError(f"Unexpected stream chunk: {raw[:200]}") from exc
            if data.get("error"):
                err = data["error"] if isinstance(data["error"], dict) else {}
                code = err.get("code") if isinstance(err.get("code"), int) else None
                raise LLMError(
                    f"Gemini stream error: {err.get('message', data['error'])}",
                    code,
                    retryable=code in RETRY_STATUSES,
                )
            candidates = data.get("candidates") or []
            if not candidates:
                reason = (data.get("promptFeedback") or {}).get("blockReason", "no candidates")
                raise LLMError(f"Gemini returned no answer: {reason}")
            cand = candidates[0]
            if cand.get("finishReason") in _BLOCKED:
                raise LLMError(f"Gemini blocked the answer: {cand['finishReason']}")
            for part in (cand.get("content") or {}).get("parts") or []:
                if part.get("text"):
                    yield TextDelta(text=part["text"])
                if "functionCall" in part:
                    fc = part["functionCall"]
                    if not isinstance(fc.get("args") or {}, dict) or not fc.get("name"):
                        raise LLMError("Gemini returned a malformed function call")
                    calls.append(self._tool_call(part))
            if cand.get("finishReason"):
                finish = _FINISH.get(cand["finishReason"], "other")
                complete = True
            meta = data.get("usageMetadata")
            if meta:
                usage = Usage(
                    prompt_tokens=meta.get("promptTokenCount", 0),
                    completion_tokens=meta.get("candidatesTokenCount", 0),
                    total_tokens=meta.get("totalTokenCount", 0),
                )
        if not complete:
            raise LLMError("Gemini stream ended before it was complete", retryable=True)
        if calls:
            yield ToolCalls(calls=calls)
            finish = "tool_calls"
        yield Done(usage=usage, finish_reason=finish)

    def _tool_call(self, part: dict) -> ToolCall:
        """The signature is a sibling of `functionCall` on the part, not a field inside it."""
        fc = part["functionCall"]
        signature = part.get("thoughtSignature") or None
        return ToolCall(
            id=f"call_{uuid.uuid4().hex[:12]}",
            name=fc["name"],
            arguments=fc.get("args") or {},
            thought_signature=_tag(self.config.model, signature) if signature else None,
        )

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for batch in batched(texts, self.max_batch):
            requests = []
            for text in batch:
                req: dict = {
                    "model": f"models/{self.config.model}",
                    "content": {"parts": [{"text": text}]},
                }
                if self.config.dimensions and self.config.send_dimensions:
                    req["outputDimensionality"] = self.config.dimensions
                requests.append(req)
            path = f"/models/{self.config.model}:batchEmbedContents"
            data = await self._post(path, {"requests": requests})
            try:
                got = [e["values"] for e in data["embeddings"]]
            except (KeyError, TypeError) as exc:
                raise LLMError(f"Unexpected embedding response: {str(data)[:300]}") from exc
            vectors += self._check_embeddings(got, len(batch))
        return vectors


def _tag(model: str, signature: str) -> str:
    """Remember which model signed a call: a signature is only valid for the model that made it."""
    return f"{model}|{signature}"


def _own_signature(model: str, tagged: str | None) -> str | None:
    tag, _, signature = (tagged or "").partition("|")
    return signature if signature and tag == model else None


def _function_call_parts(m: Message, model: str) -> list[dict]:
    parts = []
    for i, call in enumerate(m.tool_calls):
        part: dict = {"functionCall": {"name": call.name, "args": call.arguments}}
        signature = _own_signature(model, call.thought_signature)
        if signature is None and i == 0:  # only the first call of a step is checked
            signature = DUMMY_SIGNATURE
            log.warning(
                "Tool step has no thought signature from %s; sending the dummy value "
                "(reason=missing_signature, calls=%d)",
                model,
                len(m.tool_calls),
            )
        if signature:
            part["thoughtSignature"] = signature
        parts.append(part)
    return parts


def _message_to_content(m: Message, model: str) -> dict:
    if m.role == "tool":
        try:
            result = json.loads(m.content)
        except ValueError:
            result = None
        if not isinstance(result, dict):
            result = {"result": m.content if result is None else result}
        part = {"functionResponse": {"name": m.name or "", "response": result}}
        return {"role": "user", "parts": [part]}
    if m.role == "assistant":
        parts: list[dict] = [{"text": m.content}] if m.content else []
        parts += _function_call_parts(m, model)
        return {"role": "model", "parts": parts}
    return {"role": "user", "parts": [{"text": m.content}]}
