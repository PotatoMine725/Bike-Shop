import httpx
import pytest

from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.openai_compat import OpenAICompatibleProvider
from app.modules.chatbot.llm.types import Message, ProviderConfig

OK = {"choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}]}
MSG = [Message(role="user", content="hi")]


def provider(responses, *, max_retries=2):
    """Provider whose HTTP replies come from `responses` in order; records sleeps."""
    calls: list[httpx.Request] = []
    sleeps: list[float] = []
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    cfg = ProviderConfig(
        model="m",
        base_url="https://x/v1",
        api_key="k",
        max_retries=max_retries,
        retry_base_delay=1.0,
    )
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return OpenAICompatibleProvider(cfg, client=client, sleep=fake_sleep), calls, sleeps


def r(status, **kw):
    return httpx.Response(status, json=kw.pop("json", {"error": {"message": f"e{status}"}}), **kw)


async def test_retries_429_with_exponential_backoff_then_succeeds():
    p, calls, sleeps = provider([r(429), r(429), httpx.Response(200, json=OK)])
    res = await p.chat(MSG)
    assert res.message.content == "ok"
    assert len(calls) == 3
    assert sleeps == [1.0, 2.0]


async def test_honours_retry_after_header():
    p, _, sleeps = provider([r(429, headers={"Retry-After": "7"}), httpx.Response(200, json=OK)])
    await p.chat(MSG)
    assert sleeps == [7.0]


async def test_caps_retry_after():
    p, _, sleeps = provider([r(429, headers={"Retry-After": "3600"}), httpx.Response(200, json=OK)])
    await p.chat(MSG)
    assert sleeps == [30.0]


async def test_gives_up_after_max_retries_with_retryable_error():
    p, calls, sleeps = provider([r(429)] * 3, max_retries=2)
    with pytest.raises(LLMError) as exc:
        await p.chat(MSG)
    assert exc.value.status_code == 429
    assert exc.value.retryable is True
    assert len(calls) == 3
    assert len(sleeps) == 2


async def test_retries_server_errors():
    p, calls, _ = provider([r(503), httpx.Response(200, json=OK)])
    await p.chat(MSG)
    assert len(calls) == 2


async def test_does_not_retry_client_errors():
    p, calls, sleeps = provider([r(400)])
    with pytest.raises(LLMError) as exc:
        await p.chat(MSG)
    assert exc.value.retryable is False
    assert len(calls) == 1
    assert sleeps == []


async def test_retries_network_errors():
    p, calls, _ = provider([httpx.ConnectError("boom"), httpx.Response(200, json=OK)])
    await p.chat(MSG)
    assert len(calls) == 2


async def test_zero_retries_disables_retry():
    p, calls, _ = provider([r(429)], max_retries=0)
    with pytest.raises(LLMError):
        await p.chat(MSG)
    assert len(calls) == 1
