"""The body is read before its signature can be checked, so its size is capped (#64)."""

import json

from app.main import app

from .conftest import URL, count, event, sign

MAX_BODY_BYTES = 1_048_576
TOO_LARGE = {"code": "payload_too_large", "message": "Nội dung webhook quá lớn."}
CHUNK = b"x" * 65_536


def _event_of_size(size: int) -> str:
    """A valid event whose JSON body is exactly `size` bytes."""
    payload = event("customer.created", {"id": "cus_test_1", "pad": ""})
    padding = size - len(json.dumps(payload))
    payload["data"]["object"]["pad"] = "x" * padding
    body = json.dumps(payload)
    assert len(body.encode()) == size
    return body


async def test_body_at_the_limit_is_verified_as_usual(send, session_factory):
    r = await send(_event_of_size(MAX_BODY_BYTES))

    assert r.status_code == 200, r.text
    assert await count(session_factory, "stripe_events") == 1


async def test_body_over_the_limit_is_refused(send, session_factory):
    r = await send(_event_of_size(MAX_BODY_BYTES + 1))  # signed, but too big

    assert (r.status_code, r.json()) == (413, TOO_LARGE)
    assert await count(session_factory, "stripe_events") == 0


async def _stream_without_length(api, headers: dict) -> tuple:
    """Posts a long chunked body (no Content-Length); returns (response, chunks taken)."""
    taken = []

    async def chunks():
        for i in range(200):  # 12.8 MB, far over the limit
            taken.append(i)
            yield CHUNK

    r = await api.post(URL, content=chunks(), headers={"Stripe-Signature": sign("x"), **headers})
    return r, len(taken)


async def test_chunked_body_stops_at_the_limit(api, webhook_secret):
    r, taken = await _stream_without_length(api, {})

    assert (r.status_code, r.json()) == (413, TOO_LARGE)
    assert taken <= MAX_BODY_BYTES // len(CHUNK) + 2


async def test_understated_content_length_does_not_help(api, webhook_secret):
    r, taken = await _stream_without_length(api, {"Content-Length": "10"})

    assert (r.status_code, r.json()) == (413, TOO_LARGE)
    assert taken <= MAX_BODY_BYTES // len(CHUNK) + 2


async def test_declared_length_over_the_limit_is_refused_unread(api, webhook_secret):
    r, taken = await _stream_without_length(api, {"Content-Length": str(MAX_BODY_BYTES + 1)})

    assert (r.status_code, r.json()) == (413, TOO_LARGE)
    assert taken == 0


def test_openapi_lists_413():
    response = app.openapi()["paths"][URL]["post"]["responses"]["413"]
    assert response["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ErrorBody"
    }
