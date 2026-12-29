import asyncio
import json
import unicodedata
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest

from app.core.config import Settings, get_settings
from app.core.security import create_access_token, decode_access_token
from app.main import app
from app.modules.chatbot.fake_services import FakeCatalog, FakeOrders
from app.modules.chatbot.llm.base import LLMError
from app.modules.chatbot.llm.fake import FakeProvider
from app.modules.chatbot.llm.types import Done, TextDelta, ToolCall, ToolCalls
from app.modules.chatbot.pipeline import ChatPipeline
from app.modules.chatbot.ratelimit import RateLimiter, SessionLock
from app.modules.chatbot.repository import ChatRepository

from .fakes import uid


class Api:
    def __init__(self, factory, redis) -> None:
        self.llm = FakeProvider(script=[])
        self.pipeline = ChatPipeline(
            session_factory=factory,
            llm=self.llm,
            embedder=FakeProvider(),
            catalog=FakeCatalog(),
            orders=FakeOrders(),
            settings=Settings(_env_file=None),
        )
        self.redis = redis
        app.state.session_factory = factory
        app.state.chat_pipeline = self.pipeline
        self.limits(per_min=20, per_hour=60, sessions=10)
        app.state.session_lock = SessionLock(redis, ttl_seconds=30)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")

    def limits(self, per_min=20, per_hour=60, sessions=10) -> None:
        app.state.rate_limiter = RateLimiter(
            self.redis, per_min=per_min, per_hour=per_hour, sessions_per_hour=sessions
        )

    def script(self, *rounds) -> None:
        self.llm._script = [list(r) for r in rounds]

    @staticmethod
    def token(user_id: str) -> dict[str, str]:
        t = create_access_token(str(user_id), "customer")
        return {"Authorization": f"Bearer {t}"}

    async def new_session(self, headers=None) -> str:
        res = await self.client.post("/api/chat/sessions", headers=headers)
        assert res.status_code == 201
        return res.json()["id"]

    async def send(self, sid: str, content="xin chào", headers=None):
        return await self.client.post(
            f"/api/chat/sessions/{sid}/messages", json={"content": content}, headers=headers
        )


def sse(res: httpx.Response) -> list[tuple[str, dict]]:
    out = []
    for block in res.text.strip().split("\n\n"):
        if block:
            event, data = block.split("\n", 1)
            out.append((event.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return out


@pytest.fixture
async def api(session_factory, redis_client):
    a = Api(session_factory, redis_client)
    yield a
    await a.client.aclose()


ANSWER = [TextDelta(text="Chào bạn"), Done()]


async def test_create_session_returns_uuid(api):
    res = await api.client.post("/api/chat/sessions")
    assert res.status_code == 201
    assert uuid.UUID(res.json()["id"]).version == 4 and res.json()["created_at"]


async def test_message_stream_event_order_tool_token_cards_done(api):
    sid = await api.new_session()
    call = ToolCall(id="c", name="search_products", arguments={"query": "carbon"})
    api.script(
        [ToolCalls(calls=[call]), Done()],
        [TextDelta(text="Xe này nhé\n[[cards:1]]"), Done()],
    )
    res = await api.send(sid, "tìm xe carbon")
    assert res.status_code == 200
    events = sse(res)
    assert [e for e, _ in events] == ["tool", "token", "cards", "done"]
    assert events[2][1]["items"][0]["product_id"] == 1


async def test_sse_headers(api):
    sid = await api.new_session()
    api.script(ANSWER)
    res = await api.send(sid)
    assert res.headers["content-type"].startswith("text/event-stream")
    assert res.headers["cache-control"] == "no-cache" and res.headers["x-accel-buffering"] == "no"


@pytest.mark.parametrize("content", ["", "   ", "x" * 501])
async def test_validation_empty_and_501_chars_return_422(api, content):
    sid = await api.new_session()
    res = await api.send(sid, content)
    assert res.status_code == 422 and res.json()["code"] == "validation_error"


async def test_validation_missing_body_field_returns_422(api):
    sid = await api.new_session()
    res = await api.client.post(f"/api/chat/sessions/{sid}/messages", json={"text": "x"})
    assert res.status_code == 422 and res.json()["code"] == "validation_error"
    ok = await api.client.post(f"/api/chat/sessions/{sid}/messages", content=b"not json")
    assert ok.status_code == 422


async def test_500_chars_accepted(api):
    sid = await api.new_session()
    api.script(ANSWER)
    assert (await api.send(sid, "x" * 500)).status_code == 200


async def test_nfd_message_stored_as_nfc(api):
    sid = await api.new_session()
    api.script(ANSWER)
    nfd = unicodedata.normalize("NFD", "Bảo hành xe")
    assert nfd != "Bảo hành xe"
    await api.send(sid, nfd)
    history = (await api.client.get(f"/api/chat/sessions/{sid}")).json()["messages"]
    assert history[0]["content"] == "Bảo hành xe"


async def test_unknown_session_404(api):
    for sid in (str(uuid.uuid4()), "not-a-uuid"):
        res = await api.send(sid)
        assert res.status_code == 404 and res.json()["code"] == "session_not_found"
        assert (await api.client.get(f"/api/chat/sessions/{sid}")).status_code == 404


async def test_other_users_session_404_same_as_missing(api):
    sid = await api.new_session(api.token(uid(1)))
    api.script(ANSWER)
    assert (await api.send(sid, headers=api.token(uid(1)))).status_code == 200
    missing = await api.send(str(uuid.uuid4()), headers=api.token(uid(2)))
    for headers in (api.token(uid(2)), None):
        res = await api.send(sid, headers=headers)
        assert res.status_code == 404 and res.json() == missing.json()
        assert (
            await api.client.get(f"/api/chat/sessions/{sid}", headers=headers)
        ).status_code == 404


async def test_guest_session_claimed_on_first_authenticated_message(api):
    sid = await api.new_session()  # guest
    api.script(ANSWER)
    assert (await api.send(sid, headers=api.token(uid(7)))).status_code == 200
    assert (await api.send(sid)).status_code == 404  # now owned: guests are locked out
    assert (await api.send(sid, headers=api.token(uid(8)))).status_code == 404
    api.script(ANSWER)
    assert (await api.send(sid, headers=api.token(uid(7)))).status_code == 200


async def test_two_users_race_for_guest_session_only_one_succeeds(api):
    sid = await api.new_session()
    api.script(ANSWER, ANSWER)
    first, second = await asyncio.gather(
        api.send(sid, "tin của A", headers=api.token(uid(1))),
        api.send(sid, "tin của B", headers=api.token(uid(2))),
    )
    assert sorted([first.status_code, second.status_code]) in ([200, 404], [200, 409])
    winner = api.token(uid(1)) if first.status_code == 200 else api.token(uid(2))
    loser_text = "tin của B" if first.status_code == 200 else "tin của A"
    history = (await api.client.get(f"/api/chat/sessions/{sid}", headers=winner)).json()
    assert loser_text not in [m["content"] for m in history["messages"]]


async def test_second_concurrent_message_returns_409_session_busy(api):
    sid = await api.new_session()
    lock = app.state.session_lock.acquire(sid)
    await lock.__aenter__()  # a turn is "running"
    try:
        res = await api.send(sid)
        assert res.status_code == 409 and res.json()["code"] == "session_busy"
    finally:
        await lock.__aexit__(None, None, None)
    api.script(ANSWER)
    assert (await api.send(sid)).status_code == 200  # free again


async def test_lock_released_after_client_disconnect(api):
    """Drive the ASGI app by hand and hang up after the first chunk."""
    sid = await api.new_session()

    class Hanging(FakeProvider):
        async def chat_stream(self, messages, tools=None, **kw):
            yield TextDelta(text="Mình")
            await asyncio.sleep(30)

    api.pipeline.llm = Hanging()
    body = json.dumps({"content": "hi"}).encode()
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "path": f"/api/chat/sessions/{sid}/messages",
        "raw_path": b"",
        "query_string": b"",
        "headers": [
            (b"content-type", b"application/json"),
            (b"content-length", str(len(body)).encode()),
        ],
        "client": ("1.2.3.4", 1),
        "server": ("t", 80),
        "scheme": "http",
        "root_path": "",
    }
    sent_first_chunk = asyncio.Event()
    sent_body = False

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": body, "more_body": False}
        await sent_first_chunk.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        if message["type"] == "http.response.body" and message.get("body"):
            sent_first_chunk.set()

    await asyncio.wait_for(app(scope, receive, send), 5)
    api.pipeline.llm = api.llm
    api.script(ANSWER)
    assert (await api.send(sid)).status_code == 200  # lock was released


async def test_rate_limit_returns_429_with_retry_after(api):
    api.limits(per_min=2)
    sid = await api.new_session()
    api.script(ANSWER, ANSWER)
    assert (await api.send(sid)).status_code == 200
    assert (await api.send(sid)).status_code == 200
    res = await api.send(sid)
    assert res.status_code == 429 and res.json()["code"] == "rate_limited"
    assert int(res.headers["retry-after"]) >= 1


async def test_session_creation_rate_limited(api):
    api.limits(sessions=2)
    await api.new_session()
    await api.new_session()
    res = await api.client.post("/api/chat/sessions")
    assert res.status_code == 429 and "retry-after" in res.headers


async def test_idempotency_key_replay_creates_no_duplicate_messages(api):
    api.limits(per_min=1)  # a replay must not need another slot
    sid, key = await api.new_session(), str(uuid.uuid4())
    api.script(ANSWER)
    first = await api.send(sid, "hỏi", headers={"Idempotency-Key": key})
    again = await api.send(sid, "hỏi", headers={"Idempotency-Key": key})
    assert first.status_code == again.status_code == 200
    assert sse(again)[0] == ("token", {"text": "Chào bạn"}) and sse(again)[-1][0] == "done"
    assert sse(first)[-1] == sse(again)[-1]
    assert len((await api.client.get(f"/api/chat/sessions/{sid}")).json()["messages"]) == 2


async def test_retry_after_llm_failure_with_same_key_runs_again(api):
    api.limits(per_min=1)
    sid, key = await api.new_session(), str(uuid.uuid4())
    api.script([LLMError("down", 503, retryable=True)], ANSWER)
    failed = await api.send(sid, "hỏi", headers={"Idempotency-Key": key})
    assert sse(failed)[0][1]["code"] == "llm_unavailable"
    retry = await api.send(sid, "hỏi", headers={"Idempotency-Key": key})
    assert retry.status_code == 200 and sse(retry)[-1][0] == "done"


async def test_invalid_idempotency_key_422(api):
    sid = await api.new_session()
    res = await api.send(sid, headers={"Idempotency-Key": "nope"})
    assert res.status_code == 422 and res.json()["code"] == "validation_error"


async def test_get_history_hides_tool_calls_and_meta(api):
    sid = await api.new_session()
    call = ToolCall(id="c", name="search_products", arguments={"query": "carbon"})
    api.script([ToolCalls(calls=[call]), Done()], [TextDelta(text="Đây\n[[cards:1]]"), Done()])
    await api.send(sid, "carbon?")
    data = (await api.client.get(f"/api/chat/sessions/{sid}")).json()
    assert [m["role"] for m in data["messages"]] == ["user", "assistant"]
    assert set(data["messages"][1]) == {"id", "role", "content", "cards", "created_at"}
    assert data["messages"][1]["cards"][0]["product_id"] == 1 and data["messages"][0]["cards"] == []
    assert "tool_calls" not in json.dumps(data) and "chunk_ids" not in json.dumps(data)


def test_openapi_lists_the_three_chat_routes():
    paths = app.openapi()["paths"]
    assert "post" in paths["/api/chat/sessions"]
    assert "get" in paths["/api/chat/sessions/{session_id}"]
    assert "post" in paths["/api/chat/sessions/{session_id}/messages"]


async def test_user_with_uuid_subject_owns_session(api, session_factory):
    headers = api.token(uid(11))  # a seeded user: the owner column is a foreign key
    sid = await api.new_session(headers)
    api.script(ANSWER)

    assert (await api.send(sid, headers=headers)).status_code == 200

    async with session_factory() as s:
        row = await ChatRepository(s).get_session(uuid.UUID(sid))
    assert row.user_id == decode_access_token(headers["Authorization"].split()[1])["sub"]
    assert (await api.client.get(f"/api/chat/sessions/{sid}", headers=headers)).status_code == 200
    assert (await api.client.get(f"/api/chat/sessions/{sid}")).status_code == 404  # guest


async def test_token_with_non_string_subject_is_treated_as_guest(api):
    t = jwt.encode(
        {"sub": 123, "jti": "j", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        get_settings().auth_secret(),
        get_settings().jwt_algorithm,
    )
    sid = await api.new_session({"Authorization": f"Bearer {t}"})

    assert (await api.client.get(f"/api/chat/sessions/{sid}")).status_code == 200  # guest-owned
