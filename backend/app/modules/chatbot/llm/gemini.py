"""Adapter for the Google Gemini REST API (generateContent / batchEmbedContents)."""

import json
import uuid
from collections.abc import Sequence
from typing import Any

from .base import HTTPProvider, LLMError
from .types import ChatResponse, Message, ToolCall, ToolSpec, Usage

# JSON Schema keys that Gemini's OpenAPI-subset schema rejects.
_UNSUPPORTED_SCHEMA_KEYS = {"$schema", "additionalProperties", "default", "$defs", "title"}

_FINISH = {"STOP": "stop", "MAX_TOKENS": "length"}


def to_gemini_schema(schema: Any) -> Any:
    """Return a copy of a JSON Schema with keys Gemini does not accept removed."""
    if isinstance(schema, dict):
        return {
            k: to_gemini_schema(v)
            for k, v in schema.items()
            if k not in _UNSUPPORTED_SCHEMA_KEYS or k == "properties"
        }
    if isinstance(schema, list):
        return [to_gemini_schema(v) for v in schema]
    return schema


class GeminiProvider(HTTPProvider):
    def _headers(self) -> dict[str, str]:
        return {"x-goog-api-key": self.config.api_key}

    async def chat(
        self,
        messages: Sequence[Message],
        tools: Sequence[ToolSpec] | None = None,
        *,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ChatResponse:
        system = [m.content for m in messages if m.role == "system"]
        payload: dict = {
            "contents": [_message_to_content(m) for m in messages if m.role != "system"]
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

        data = await self._post(f"/models/{self.config.model}:generateContent", payload)
        candidates = data.get("candidates") or []
        if not candidates:
            reason = (data.get("promptFeedback") or {}).get("blockReason", "no candidates")
            raise LLMError(f"Gemini returned no answer: {reason}")
        cand = candidates[0]
        parts = (cand.get("content") or {}).get("parts") or []
        text = "".join(p["text"] for p in parts if "text" in p)
        calls = [
            ToolCall(
                id=f"call_{uuid.uuid4().hex[:12]}",
                name=p["functionCall"]["name"],
                arguments=p["functionCall"].get("args") or {},
            )
            for p in parts
            if "functionCall" in p
        ]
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

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        requests = []
        for text in texts:
            req: dict = {
                "model": f"models/{self.config.model}",
                "content": {"parts": [{"text": text}]},
            }
            if self.config.dimensions:
                req["outputDimensionality"] = self.config.dimensions
            requests.append(req)
        data = await self._post(
            f"/models/{self.config.model}:batchEmbedContents", {"requests": requests}
        )
        try:
            vectors = [e["values"] for e in data["embeddings"]]
        except (KeyError, TypeError) as exc:
            raise LLMError(f"Unexpected embedding response: {str(data)[:300]}") from exc
        return self._check_dimensions(vectors)


def _message_to_content(m: Message) -> dict:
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
        parts += [{"functionCall": {"name": c.name, "args": c.arguments}} for c in m.tool_calls]
        return {"role": "model", "parts": parts}
    return {"role": "user", "parts": [{"text": m.content}]}
