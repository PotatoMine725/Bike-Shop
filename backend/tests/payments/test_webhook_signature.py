"""The webhook trusts only bodies signed with STRIPE_WEBHOOK_SECRET, checked on the raw body
(#64, AC25)."""

import json
import time

from app.core.config import Settings, get_settings
from app.main import app

from .conftest import (
    URL,
    checkout_session,
    count,
    event,
    make_user,
    order_state,
    order_with_session,
    sign,
)

INVALID = {"code": "invalid_signature", "message": "Chữ ký webhook không hợp lệ."}


async def _paid_event(session_factory) -> tuple[int, str]:
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_sig")
    body = json.dumps(
        event("checkout.session.completed", checkout_session("cs_test_sig", order_id, 1_150_000))
    )
    return order_id, body


async def _assert_untouched(session_factory, order_id: int) -> None:
    assert await count(session_factory, "stripe_events") == 0
    assert (await order_state(session_factory, order_id))[:2] == ("pending_payment", "pending")


async def test_valid_signature_is_accepted(send):
    r = await send(event("customer.created", {"id": "cus_test_1"}))

    assert r.status_code == 200, r.text
    assert r.json() == {"received": True}


async def test_missing_signature_header(send, session_factory):
    order_id, body = await _paid_event(session_factory)

    r = await send(body, headers={})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_signature_from_another_secret(send, session_factory):
    order_id, body = await _paid_event(session_factory)

    r = await send(body, headers={"Stripe-Signature": sign(body, "whsec_someone_else")})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_body_changed_after_signing(send, session_factory):
    order_id, body = await _paid_event(session_factory)
    header = sign(body)
    tampered = body.replace("1150000", "1150001")
    assert tampered != body

    r = await send(tampered, headers={"Stripe-Signature": header})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_reformatted_body_is_refused(send, session_factory):
    """Same JSON, different bytes: the signature covers the raw body, not parsed JSON."""
    order_id, body = await _paid_event(session_factory)
    header = sign(body)

    r = await send(json.dumps(json.loads(body), indent=2), headers={"Stripe-Signature": header})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_old_signature_is_refused(send, session_factory):
    order_id, body = await _paid_event(session_factory)

    r = await send(body, headers={"Stripe-Signature": sign(body, timestamp=int(time.time()) - 600)})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_garbled_header(send, session_factory):
    order_id, body = await _paid_event(session_factory)

    r = await send(body, headers={"Stripe-Signature": "not-a-signature"})

    assert (r.status_code, r.json()) == (400, INVALID)
    await _assert_untouched(session_factory, order_id)


async def test_signed_body_that_is_not_json(send, session_factory):
    r = await send("this is not json")

    assert (r.status_code, r.json()) == (400, INVALID)
    assert await count(session_factory, "stripe_events") == 0


async def test_no_secret_configured(api, session_factory):
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_webhook_secret="")
    try:
        body = json.dumps(event("customer.created", {"id": "cus_test_1"}))
        r = await api.post(URL, content=body, headers={"Stripe-Signature": sign(body)})
    finally:
        app.dependency_overrides.pop(get_settings, None)

    assert r.status_code == 503
    assert r.json()["code"] == "payment_not_configured"


def test_openapi_lists_webhook():
    op = app.openapi()["paths"][URL]["post"]
    assert "security" not in op
    for status in ("200", "400", "500", "503"):
        assert status in op["responses"], status
    for status in ("400", "500", "503"):
        schema = op["responses"][status]["content"]["application/json"]["schema"]
        assert schema == {"$ref": "#/components/schemas/ErrorBody"}, status
