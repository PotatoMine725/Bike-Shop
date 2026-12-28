"""Queueing the mail must not delay the webhook answer or stall other requests (#64). These run
a real uvicorn server: the in-process client only returns once background work has finished."""

import asyncio
import json
import threading
import time

import httpx
import pytest
import uvicorn
from sqlalchemy import text

from app.db.session import get_session
from app.main import app
from app.modules.orders import notify
from app.modules.orders.refund_service import RefundService
from app.workers.celery_app import celery_app
from tests.orders.admin_helpers import make_admin
from tests.orders.conftest import ADDRESS, auth, insert_order, payments  # noqa: F401
from tests.silent_broker import silent_broker

from .conftest import (
    URL,
    checkout_session,
    event,
    make_user,
    order_state,
    order_with_session,
    sign,
)


@pytest.fixture
async def server(session_factory, webhook_secret):
    async def override_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    config = uvicorn.Config(app, port=0, lifespan="off", log_level="warning")
    srv = uvicorn.Server(config)
    task = asyncio.create_task(srv.serve())
    while not srv.started:
        await asyncio.sleep(0.01)
    port = srv.servers[0].sockets[0].getsockname()[1]
    async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", timeout=30) as client:
        yield client
    srv.should_exit = True
    await task
    app.dependency_overrides.pop(get_session, None)


async def _paid_order(session_factory) -> tuple[int, str]:
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_slow")
    obj = checkout_session("cs_test_slow", order_id, 1_150_000, payment_intent="pi_test_slow")
    return order_id, json.dumps(event("checkout.session.completed", obj))


async def test_slow_mail_does_not_hold_the_response_or_other_requests(
    server, session_factory, monkeypatch
):
    order_id, body = await _paid_order(session_factory)
    release, started = threading.Event(), threading.Event()
    released_by_test: list[bool] = []

    def stuck_mail(*_args):
        started.set()
        released_by_test.append(release.wait(timeout=5))

    monkeypatch.setattr(notify, "enqueue_order_email", stuck_mail)

    r = await server.post(URL, content=body, headers={"Stripe-Signature": sign(body)})
    assert await asyncio.to_thread(started.wait, 5)
    health = await server.get("/api/health")
    release.set()
    while not released_by_test:
        await asyncio.sleep(0.01)

    assert (r.status_code, health.status_code) == (200, 200)
    # False would mean the mail timed out before the test got its answers.
    assert released_by_test == [True]
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")


async def test_unreachable_broker_answers_quickly(server, session_factory, monkeypatch, caplog):
    order_id, body = await _paid_order(session_factory)
    monkeypatch.setitem(celery_app.conf, "broker_url", "redis://127.0.0.1:1/0")
    # Drop connections already pooled for the real broker, so the dead one is really used.
    monkeypatch.setattr(celery_app, "_pool", None)
    monkeypatch.setattr(celery_app.amqp, "_producer_pool", None)

    start = time.perf_counter()
    r = await server.post(URL, content=body, headers={"Stripe-Signature": sign(body)})
    elapsed = time.perf_counter() - start

    assert r.status_code == 200, r.text
    assert elapsed < 2
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
    async with asyncio.timeout(30):  # the failure is logged, after the response
        while "could not queue order_paid mail" not in caplog.text:
            await asyncio.sleep(0.05)


async def test_silent_broker_answers_quickly_and_gives_up(
    server, session_factory, monkeypatch, caplog
):
    order_id, body = await _paid_order(session_factory)
    with silent_broker() as url:
        monkeypatch.setitem(celery_app.conf, "broker_url", url)
        monkeypatch.setattr(celery_app, "_pool", None)
        monkeypatch.setattr(celery_app.amqp, "_producer_pool", None)

        start = time.perf_counter()
        r = await server.post(URL, content=body, headers={"Stripe-Signature": sign(body)})
        elapsed = time.perf_counter() - start

        assert r.status_code == 200, r.text
        assert elapsed < 2
        assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
        async with asyncio.timeout(15):  # the queueing attempt ends, and says so
            while "could not queue order_paid mail" not in caplog.text:
                await asyncio.sleep(0.05)


async def test_slow_refund_mail_holds_neither_the_webhook_nor_the_admin(
    server,
    session_factory,
    payments,  # noqa: F811
    monkeypatch,
):
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    admin = await make_admin(session_factory)
    release = threading.Event()
    queued: list[tuple[int, str]] = []
    released_by_test: list[bool] = []

    def stuck_mail(order_id: int, kind: str) -> None:
        queued.append((order_id, kind))
        released_by_test.append(release.wait(timeout=10))

    monkeypatch.setattr(notify, "enqueue_order_email", stuck_mail)

    async def refunding_order(intent: str) -> int:
        order_id = await insert_order(
            session_factory,
            await make_user(session_factory),
            status="paid",
            address=ADDRESS,
            payment_status="paid",
        )
        async with session_factory() as s:
            await s.execute(
                text("UPDATE payments SET stripe_payment_intent_id = :i WHERE order_id = :o"),
                {"i": intent, "o": order_id},
            )
            await s.commit()
        return order_id

    clicked = await refunding_order("pi_clicked")
    hooked = await refunding_order("pi_hooked")
    async with session_factory() as s:
        await RefundService(s).start(hooked, admin)
    obj = {
        "id": "re_hooked",
        "object": "refund",
        "status": "succeeded",
        "amount": 1_150_000,
        "payment_intent": "pi_hooked",
        "metadata": {},
    }
    body = json.dumps(event("refund.updated", obj))

    start = time.perf_counter()
    hook = await server.post(URL, content=body, headers={"Stripe-Signature": sign(body)})
    click = await server.post(f"/api/admin/orders/{clicked}/refund", headers=auth(admin))
    elapsed = time.perf_counter() - start
    release.set()
    async with asyncio.timeout(20):
        while len(released_by_test) < 2:
            await asyncio.sleep(0.01)

    assert (hook.status_code, click.status_code) == (200, 200), click.text
    assert elapsed < 8
    assert released_by_test == [True, True]
    assert queued == [(hooked, "order_refunded"), (clicked, "order_refunded")]
