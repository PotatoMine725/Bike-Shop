"""CHAT-153: a tool turn that several providers answer must never hit a signature 400.

`FakeGemini` enforces the documented Gemini 3.x rule on every request: the first function call of
each model step after the newest user text must carry a `thoughtSignature`."""

import json

import httpx

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.fallback import FallbackProvider
from app.modules.chatbot.llm.gemini import GeminiProvider
from app.modules.chatbot.llm.types import (
    Done,
    Message,
    ProviderConfig,
    TextDelta,
    ToolCall,
    ToolCalls,
    ToolSpec,
)

from .stream_helpers import sse, sse_response, stream_client

DUMMY = "skip_thought_signature_validator"
CFG = ProviderConfig(
    model="gemini-flash",
    base_url="https://gem.example.com/v1beta",
    api_key="gk",
    max_retries=0,
    retry_base_delay=0.0,
)
TOOLS = [ToolSpec(name="check_stock"), ToolSpec(name="get_price")]


def missing_signature(contents: list[dict]) -> str | None:
    user_text = [
        i
        for i, c in enumerate(contents)
        if c["role"] == "user" and any("text" in p for p in c["parts"])
    ]
    for content in contents[(user_text[-1] if user_text else -1) + 1 :]:
        calls = [p for p in content["parts"] if "functionCall" in p]
        if content["role"] == "model" and calls and not calls[0].get("thoughtSignature"):
            return "Function call is missing a thought_signature in functionCall parts."
    return None


class FakeGemini:
    """`replies`: ("text", str) | ("calls", [(name, sig | None), ...]) | ("status", int)."""

    def __init__(self, replies: list[tuple]) -> None:
        self.replies = list(replies)
        self.payloads: list[dict] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        self.payloads.append(payload)
        problem = missing_signature(payload["contents"])
        if problem:
            return httpx.Response(400, json={"error": {"code": 400, "message": problem}})
        kind, value = self.replies.pop(0)
        if kind == "status":
            return httpx.Response(value, json={"error": {"code": value, "message": "busy"}})
        if kind == "text":
            parts = [{"text": value}]
        else:
            parts = []
            for name, sig in value:
                part = {"functionCall": {"name": name, "args": {"product_id": 7}}}
                if sig:
                    part["thoughtSignature"] = sig
                parts.append(part)
        body = {
            "candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": "STOP"}]
        }
        return sse_response(sse(body))

    def model_steps(self, request_no: int) -> list[dict]:
        return [c for c in self.payloads[request_no]["contents"] if c["role"] == "model"]


def gemini(replies: list[tuple]) -> tuple[GeminiProvider, FakeGemini]:
    server = FakeGemini(replies)
    return GeminiProvider(CFG, client=stream_client(server)), server


def calls_event(call_id: str, name: str = "check_stock") -> list:
    call = ToolCall(id=call_id, name=name, arguments={"product_id": 7})
    return [ToolCalls(calls=[call]), Done(finish_reason="tool_calls")]


async def run_turn(llm, rounds: int = 4) -> str:
    """The pipeline's tool loop, minus DB and prompts."""
    convo = [
        Message(role="system", content="rules"),
        Message(role="user", content="xe 7 còn hàng không?"),
    ]
    for _ in range(rounds):
        text, calls = [], []
        async for event in llm.chat_stream(convo, TOOLS):
            if isinstance(event, TextDelta):
                text.append(event.text)
            elif isinstance(event, ToolCalls):
                calls = event.calls
        if not calls:
            return "".join(text)
        convo.append(Message(role="assistant", content="".join(text), tool_calls=calls))
        convo += [
            Message(role="tool", tool_call_id=c.id, name=c.name, content='{"stock": 3}')
            for c in calls
        ]
    raise AssertionError("no final answer")


async def test_fallback_answers_round_one_then_gemini_takes_the_unsigned_history():
    primary, server = gemini([("status", 429), ("text", "Còn 3 xe")])
    fallback = FakeProvider(script=[calls_event("c1")])

    answer = await run_turn(FallbackProvider(primary, fallback))

    assert answer == "Còn 3 xe"
    assert server.model_steps(1)[0]["parts"][0]["thoughtSignature"] == DUMMY


async def test_signed_step_then_fallback_step_then_gemini_keeps_both_correct():
    primary, server = gemini(
        [("calls", [("check_stock", "sig-A")]), ("status", 503), ("text", "Xong")]
    )
    fallback = FakeProvider(script=[calls_event("c2", "get_price")])

    answer = await run_turn(FallbackProvider(primary, fallback))

    assert answer == "Xong"
    first, second = [s["parts"][0]["thoughtSignature"] for s in server.model_steps(2)]
    assert first.endswith("sig-A")  # the adapter's own signature goes back, not the dummy
    assert second == DUMMY


async def test_gemini_as_the_fallback_sees_an_unsigned_history_from_its_first_call():
    primary = FakeProvider(
        script=[calls_event("c1"), [LLMError("overloaded", 503, retryable=True)]]
    )
    fallback, server = gemini([("text", "Còn 3 xe")])

    answer = await run_turn(FallbackProvider(primary, fallback))

    assert answer == "Còn 3 xe"
    assert server.model_steps(0)[0]["parts"][0]["thoughtSignature"] == DUMMY


async def test_three_tool_rounds_then_final_answer_without_tools_has_no_signature_error():
    primary, server = gemini(
        [
            ("status", 429),
            ("calls", [("get_price", "sig-B")]),
            ("status", 429),
            ("text", "Giá 4.5 triệu, còn 3 xe"),
        ]
    )
    fallback = FakeProvider(script=[calls_event("c1"), calls_event("c3")])

    answer = await run_turn(FallbackProvider(primary, fallback))

    assert answer == "Giá 4.5 triệu, còn 3 xe"
    signatures = [s["parts"][0]["thoughtSignature"] for s in server.model_steps(3)]
    assert signatures[0] == DUMMY and signatures[1].endswith("sig-B") and signatures[2] == DUMMY
