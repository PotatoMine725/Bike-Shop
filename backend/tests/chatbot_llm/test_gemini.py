import pytest

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.gemini import GeminiProvider
from app.modules.chatbot.llm.types import Message, ProviderConfig, ToolCall

from .conftest import Recorder

CFG = ProviderConfig(
    model="gemini-flash",
    base_url="https://gem.example.com/v1beta",
    api_key="gk",
    dimensions=3,
    max_retries=0,
)


async def test_chat_maps_messages_tools_and_parses_text(make_client, stock_tool):
    rec = Recorder(
        {
            "candidates": [
                {
                    "content": {"role": "model", "parts": [{"text": "Xin chào"}]},
                    "finishReason": "STOP",
                }
            ],
            "usageMetadata": {
                "promptTokenCount": 5,
                "candidatesTokenCount": 2,
                "totalTokenCount": 7,
            },
        }
    )
    res = await GeminiProvider(CFG, client=make_client(rec)).chat(
        [Message(role="system", content="be nice"), Message(role="user", content="hi")],
        tools=[stock_tool],
        temperature=0.3,
        max_tokens=50,
    )

    assert str(rec.last.url) == "https://gem.example.com/v1beta/models/gemini-flash:generateContent"
    assert rec.last.headers["x-goog-api-key"] == "gk"
    p = rec.payload
    assert p["systemInstruction"] == {"parts": [{"text": "be nice"}]}
    assert p["contents"] == [{"role": "user", "parts": [{"text": "hi"}]}]
    # JSON schema is converted once: Gemini rejects `additionalProperties`
    assert p["tools"] == [
        {
            "functionDeclarations": [
                {
                    "name": "check_stock",
                    "description": "Check stock of a product",
                    "parameters": {
                        "type": "object",
                        "properties": {"product_id": {"type": "integer"}},
                        "required": ["product_id"],
                    },
                }
            ]
        }
    ]
    assert p["generationConfig"] == {"temperature": 0.3, "maxOutputTokens": 50}
    assert res.message.role == "assistant"
    assert res.message.content == "Xin chào"
    assert (res.usage.prompt_tokens, res.usage.completion_tokens, res.usage.total_tokens) == (
        5,
        2,
        7,
    )
    assert res.finish_reason == "stop"


async def test_chat_parses_function_call_and_generates_id(make_client):
    rec = Recorder(
        {
            "candidates": [
                {
                    "content": {
                        "role": "model",
                        "parts": [
                            {"functionCall": {"name": "check_stock", "args": {"product_id": 7}}}
                        ],
                    },
                    "finishReason": "STOP",
                }
            ]
        }
    )
    res = await GeminiProvider(CFG, client=make_client(rec)).chat(
        [Message(role="user", content="x")]
    )

    (call,) = res.message.tool_calls
    assert call.name == "check_stock"
    assert call.arguments == {"product_id": 7}
    assert call.id  # Gemini returns no id; adapter must invent a stable one
    assert res.finish_reason == "tool_calls"


async def test_chat_serialises_tool_round_trip(make_client):
    rec = Recorder(
        {"candidates": [{"content": {"parts": [{"text": "Còn 3 xe"}]}, "finishReason": "STOP"}]}
    )
    history = [
        Message(role="user", content="còn hàng không?"),
        Message(
            role="assistant",
            tool_calls=[ToolCall(id="c1", name="check_stock", arguments={"product_id": 7})],
        ),
        Message(role="tool", tool_call_id="c1", name="check_stock", content='{"stock": 3}'),
    ]
    await GeminiProvider(CFG, client=make_client(rec)).chat(history)

    assert rec.payload["contents"] == [
        {"role": "user", "parts": [{"text": "còn hàng không?"}]},
        {
            "role": "model",
            "parts": [
                {
                    "functionCall": {"name": "check_stock", "args": {"product_id": 7}},
                    # CHAT-096: a call no Gemini model signed gets Google's documented dummy
                    "thoughtSignature": "skip_thought_signature_validator",
                }
            ],
        },
        {
            "role": "user",
            "parts": [{"functionResponse": {"name": "check_stock", "response": {"stock": 3}}}],
        },
    ]


async def test_chat_wraps_non_object_tool_result(make_client):
    rec = Recorder(
        {"candidates": [{"content": {"parts": [{"text": "ok"}]}, "finishReason": "STOP"}]}
    )
    await GeminiProvider(CFG, client=make_client(rec)).chat(
        [Message(role="tool", tool_call_id="c1", name="t", content="plain text")]
    )
    part = rec.payload["contents"][0]["parts"][0]
    assert part == {"functionResponse": {"name": "t", "response": {"result": "plain text"}}}


async def test_chat_raises_on_http_error(make_client):
    rec = Recorder({"error": {"message": "quota exceeded"}}, status=429)
    with pytest.raises(LLMError) as exc:
        await GeminiProvider(CFG, client=make_client(rec)).chat([Message(role="user", content="x")])
    assert exc.value.status_code == 429
    assert "quota exceeded" in str(exc.value)


async def test_chat_raises_when_response_blocked(make_client):
    rec = Recorder({"promptFeedback": {"blockReason": "SAFETY"}})
    with pytest.raises(LLMError, match="SAFETY"):
        await GeminiProvider(CFG, client=make_client(rec)).chat([Message(role="user", content="x")])


async def test_embed_uses_batch_endpoint_with_dimensions(make_client):
    rec = Recorder({"embeddings": [{"values": [0.1, 0.2, 0.3]}, {"values": [0.4, 0.5, 0.6]}]})
    vecs = await GeminiProvider(CFG, client=make_client(rec)).embed(["a", "b"])

    assert (
        str(rec.last.url) == "https://gem.example.com/v1beta/models/gemini-flash:batchEmbedContents"
    )
    assert rec.payload["requests"] == [
        {
            "model": "models/gemini-flash",
            "content": {"parts": [{"text": t}]},
            "outputDimensionality": 3,
        }
        for t in ("a", "b")
    ]
    assert vecs == [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]]


async def test_embed_rejects_wrong_dimension(make_client):
    rec = Recorder({"embeddings": [{"values": [0.1]}]})
    with pytest.raises(LLMError, match="dimension"):
        await GeminiProvider(CFG, client=make_client(rec)).embed(["a"])


async def test_chat_raises_when_candidate_blocked_by_safety(make_client):
    rec = Recorder({"candidates": [{"content": {}, "finishReason": "SAFETY"}]})
    with pytest.raises(LLMError, match="SAFETY"):
        await GeminiProvider(CFG, client=make_client(rec)).chat([Message(role="user", content="x")])


async def test_embed_splits_large_batches(make_client):
    rec = Recorder({"embeddings": []})

    def respond(request):
        import json

        n = len(json.loads(request.content)["requests"])
        rec.requests.append(request)
        import httpx

        return httpx.Response(200, json={"embeddings": [{"values": [0.1, 0.2, 0.3]}] * n})

    import httpx

    provider = GeminiProvider(CFG, client=httpx.AsyncClient(transport=httpx.MockTransport(respond)))
    vecs = await provider.embed([str(i) for i in range(GeminiProvider.max_batch + 1)])
    assert len(vecs) == GeminiProvider.max_batch + 1
    assert len(rec.requests) == 2


async def test_embed_rejects_missing_vectors(make_client):
    rec = Recorder({"embeddings": [{"values": [0.1, 0.2, 0.3]}]})
    with pytest.raises(LLMError, match="2"):
        await GeminiProvider(CFG, client=make_client(rec)).embed(["a", "b"])


async def test_embed_can_skip_dimensions(make_client):
    cfg = CFG.model_copy(update={"send_dimensions": False})
    rec = Recorder({"embeddings": [{"values": [0.1, 0.2, 0.3]}]})
    await GeminiProvider(cfg, client=make_client(rec)).embed(["a"])
    assert "outputDimensionality" not in rec.payload["requests"][0]
