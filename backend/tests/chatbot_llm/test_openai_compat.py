import pytest

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.openai_compat import OpenAICompatibleProvider
from app.modules.chatbot.llm.types import Message, ProviderConfig, ToolCall

from .conftest import Recorder

CFG = ProviderConfig(
    model="m1", base_url="https://api.example.com/v1/", api_key="k", dimensions=3, max_retries=0
)


async def test_chat_sends_openai_payload_and_parses_text(make_client, stock_tool):
    rec = Recorder(
        {
            "choices": [
                {"message": {"role": "assistant", "content": "Xin chào"}, "finish_reason": "stop"}
            ],
            "usage": {"prompt_tokens": 5, "completion_tokens": 2, "total_tokens": 7},
        }
    )
    provider = OpenAICompatibleProvider(CFG, client=make_client(rec))

    res = await provider.chat(
        [Message(role="system", content="be nice"), Message(role="user", content="hi")],
        tools=[stock_tool],
        temperature=0.2,
        max_tokens=100,
    )

    assert str(rec.last.url) == "https://api.example.com/v1/chat/completions"
    assert rec.last.headers["authorization"] == "Bearer k"
    assert rec.payload["model"] == "m1"
    assert rec.payload["messages"] == [
        {"role": "system", "content": "be nice"},
        {"role": "user", "content": "hi"},
    ]
    assert rec.payload["tools"] == [
        {
            "type": "function",
            "function": {
                "name": "check_stock",
                "description": "Check stock of a product",
                "parameters": stock_tool.parameters,
            },
        }
    ]
    assert rec.payload["temperature"] == 0.2
    assert rec.payload["max_tokens"] == 100
    assert res.message.role == "assistant"
    assert res.message.content == "Xin chào"
    assert res.usage.total_tokens == 7
    assert res.finish_reason == "stop"


async def test_chat_omits_tools_when_none(make_client):
    rec = Recorder({"choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}]})
    await OpenAICompatibleProvider(CFG, client=make_client(rec)).chat(
        [Message(role="user", content="hi")]
    )
    assert "tools" not in rec.payload
    assert "temperature" not in rec.payload


async def test_chat_parses_tool_calls(make_client):
    rec = Recorder(
        {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": "call_1",
                                "type": "function",
                                "function": {
                                    "name": "check_stock",
                                    "arguments": '{"product_id": 7}',
                                },
                            }
                        ],
                    },
                    "finish_reason": "tool_calls",
                }
            ]
        }
    )
    res = await OpenAICompatibleProvider(CFG, client=make_client(rec)).chat(
        [Message(role="user", content="còn hàng không?")]
    )
    assert res.message.content == ""
    assert res.message.tool_calls == [
        ToolCall(id="call_1", name="check_stock", arguments={"product_id": 7})
    ]
    assert res.finish_reason == "tool_calls"


async def test_chat_serialises_tool_round_trip(make_client):
    rec = Recorder({"choices": [{"message": {"content": "Còn 3 xe"}, "finish_reason": "stop"}]})
    history = [
        Message(role="user", content="còn hàng không?"),
        Message(
            role="assistant",
            tool_calls=[ToolCall(id="call_1", name="check_stock", arguments={"product_id": 7})],
        ),
        Message(role="tool", tool_call_id="call_1", name="check_stock", content='{"stock": 3}'),
    ]
    await OpenAICompatibleProvider(CFG, client=make_client(rec)).chat(history)

    assistant, tool = rec.payload["messages"][1:]
    assert assistant["tool_calls"] == [
        {
            "id": "call_1",
            "type": "function",
            "function": {"name": "check_stock", "arguments": '{"product_id": 7}'},
        }
    ]
    assert tool == {"role": "tool", "tool_call_id": "call_1", "content": '{"stock": 3}'}


async def test_chat_never_sends_a_thought_signature(make_client):
    rec = Recorder({"choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}]})
    call = ToolCall(id="call_1", name="check_stock", arguments={}, thought_signature="sig-1")
    history = [
        Message(role="user", content="x"),
        Message(role="assistant", tool_calls=[call]),
        Message(role="tool", tool_call_id="call_1", name="check_stock", content="{}"),
    ]
    await OpenAICompatibleProvider(CFG, client=make_client(rec)).chat(history)

    assert "sig-1" not in rec.last.content.decode()


async def test_chat_raises_llm_error_on_http_error(make_client):
    rec = Recorder({"error": {"message": "rate limited"}}, status=429)
    with pytest.raises(LLMError) as exc:
        await OpenAICompatibleProvider(CFG, client=make_client(rec)).chat(
            [Message(role="user", content="hi")]
        )
    assert exc.value.status_code == 429
    assert "rate limited" in str(exc.value)


async def test_embed_sends_input_and_returns_vectors_in_order(make_client):
    rec = Recorder(
        {
            "data": [
                {"index": 1, "embedding": [0.4, 0.5, 0.6]},
                {"index": 0, "embedding": [0.1, 0.2, 0.3]},
            ]
        }
    )
    vecs = await OpenAICompatibleProvider(CFG, client=make_client(rec)).embed(["a", "b"])

    assert str(rec.last.url) == "https://api.example.com/v1/embeddings"
    assert rec.payload == {"model": "m1", "input": ["a", "b"], "dimensions": 3}
    assert vecs == [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]]


async def test_embed_rejects_wrong_dimension(make_client):
    rec = Recorder({"data": [{"index": 0, "embedding": [0.1, 0.2]}]})
    with pytest.raises(LLMError, match="dimension"):
        await OpenAICompatibleProvider(CFG, client=make_client(rec)).embed(["a"])


async def test_embed_empty_list_makes_no_request(make_client):
    rec = Recorder({})
    assert await OpenAICompatibleProvider(CFG, client=make_client(rec)).embed([]) == []
    assert rec.requests == []


async def test_non_json_success_body_raises_llm_error():
    import httpx

    client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<html>proxy</html>"))
    )
    with pytest.raises(LLMError, match="JSON"):
        await OpenAICompatibleProvider(CFG, client=client).chat([Message(role="user", content="x")])


async def test_embed_rejects_missing_vectors(make_client):
    rec = Recorder({"data": [{"index": 0, "embedding": [0.1, 0.2, 0.3]}]})
    with pytest.raises(LLMError, match="2"):
        await OpenAICompatibleProvider(CFG, client=make_client(rec)).embed(["a", "b"])


async def test_embed_can_skip_dimensions(make_client):
    cfg = CFG.model_copy(update={"send_dimensions": False})
    rec = Recorder({"data": [{"index": 0, "embedding": [0.1, 0.2, 0.3]}]})
    await OpenAICompatibleProvider(cfg, client=make_client(rec)).embed(["a"])
    assert "dimensions" not in rec.payload


async def test_embed_splits_large_batches():
    import json

    import httpx

    sizes = []

    def respond(request):
        n = len(json.loads(request.content)["input"])
        sizes.append(n)
        return httpx.Response(
            200, json={"data": [{"index": i, "embedding": [0.1, 0.2, 0.3]} for i in range(n)]}
        )

    provider = OpenAICompatibleProvider(
        CFG, client=httpx.AsyncClient(transport=httpx.MockTransport(respond))
    )
    n = OpenAICompatibleProvider.max_batch * 2 + 1
    vecs = await provider.embed([str(i) for i in range(n)])
    assert len(vecs) == n
    assert sizes == [OpenAICompatibleProvider.max_batch] * 2 + [1]
