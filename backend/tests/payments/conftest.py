"""Webhook test helpers: Stripe events signed with a fake secret, like Stripe signs them, sent
as raw bodies to the real app. Never calls Stripe."""

import json
import time
import uuid

import httpx
import pytest
import stripe
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.orders import notify
from tests.orders.conftest import (  # noqa: F401  (fixtures are found by name)
    api,
    cart_rows,
    catalog,
    count,
    engine,
    fetch_all,
    insert_order,
    make_user,
    migrated_db,
    put_line,
    session_factory,
)

SECRET = "whsec_test_fake_secret"
URL = "/api/payments/stripe/webhook"


def checkout_session(
    session_id: str,
    order_id: int,
    amount: int,
    *,
    payment_status: str = "paid",
    currency: str = "vnd",
    payment_intent: str | None = "pi_test_1",
    status: str = "complete",
) -> dict:
    """The parts of a Checkout Session object the webhook reads."""
    return {
        "id": session_id,
        "object": "checkout.session",
        "status": status,
        "payment_status": payment_status,
        "amount_total": amount,
        "currency": currency,
        "payment_intent": payment_intent,
        "client_reference_id": "BK2612-0001",
        "metadata": {"order_id": str(order_id), "order_code": "BK2612-0001"},
    }


def event(type_: str, obj: dict, event_id: str | None = None) -> dict:
    return {
        "id": event_id or f"evt_test_{uuid.uuid4().hex}",
        "object": "event",
        "type": type_,
        "api_version": "2026-12-16.endive",
        "created": int(time.time()),
        "livemode": False,
        "data": {"object": obj},
    }


def sign(body: str, secret: str = SECRET, timestamp: int | None = None) -> str:
    return stripe.WebhookSignature.generate_signature_header(body, secret, timestamp)


@pytest.fixture
def webhook_secret():
    """The app's settings with the fake signing secret."""
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_webhook_secret=SECRET)
    yield SECRET
    app.dependency_overrides.pop(get_settings, None)


@pytest.fixture
async def send(api, session_factory, webhook_secret):  # noqa: F811
    """Posts an event (dict) or a raw body, signed with the fake secret unless `headers` says
    otherwise. `stripe_events` is emptied before and after each test."""

    async def truncate() -> None:
        async with session_factory() as s:
            await s.execute(text("TRUNCATE stripe_events"))
            await s.commit()

    await truncate()

    async def _send(payload: dict | str, *, headers: dict | None = None) -> httpx.Response:
        body = payload if isinstance(payload, str) else json.dumps(payload)
        if headers is None:
            headers = {"Stripe-Signature": sign(body)}
        return await api.post(
            URL, content=body.encode(), headers={"Content-Type": "application/json", **headers}
        )

    yield _send
    await truncate()


@pytest.fixture
def mails(monkeypatch) -> list[tuple[int, str]]:
    """Order mails queued, instead of sending them to Celery."""
    queued: list[tuple[int, str]] = []
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: queued.append((o, k)))
    return queued


async def order_with_session(
    factory, user_id: str, session_id: str, items: list[tuple[int, int]] = (), **kwargs
) -> int:
    """A `pending_payment` order (see insert_order) whose payment has Checkout Session
    `session_id`; returns its id."""
    order_id = await insert_order(factory, user_id, items=items, **kwargs)
    async with factory() as s:
        await s.execute(
            text("UPDATE payments SET stripe_session_id = :s WHERE order_id = :o"),
            {"s": session_id, "o": order_id},
        )
        await s.commit()
    return order_id


async def order_state(factory, order_id: int) -> tuple:
    """(order status, payment status, review_reason, payment intent, paid_at is set)."""
    [row] = await fetch_all(
        factory,
        "SELECT o.status, p.status, p.review_reason, p.stripe_payment_intent_id, "
        "p.paid_at IS NOT NULL FROM orders o JOIN payments p ON p.order_id = o.id "
        "WHERE o.id = :o",
        o=order_id,
    )
    return row
