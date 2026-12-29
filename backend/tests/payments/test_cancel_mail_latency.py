"""Cancelling an order the customer has just paid queues the paid mail: that must not delay the
answer or stall other requests (#65). Real uvicorn server, as in the webhook latency tests."""

import asyncio
import threading

from app.modules.orders import notify
from tests.orders.conftest import auth, fetch_all, payments  # noqa: F401

from .conftest import make_user, order_state, order_with_session
from .test_webhook_mail_latency import server  # noqa: F401  (fixture found by name)


async def test_slow_mail_does_not_hold_the_cancel_answer_or_other_requests(
    server,  # noqa: F811
    session_factory,
    payments,  # noqa: F811
    monkeypatch,
):
    user_id = await make_user(session_factory)
    order_id = await order_with_session(session_factory, user_id, "cs_test_slow_cancel")
    payments.open_session("cs_test_slow_cancel", order_id, 1_150_000)
    payments.pay("cs_test_slow_cancel")  # the webhook has not arrived yet
    [(code,)] = await fetch_all(
        session_factory, "SELECT code FROM orders WHERE id = :o", o=order_id
    )
    release, started = threading.Event(), threading.Event()
    calls: list[tuple] = []
    released_by_test: list[bool] = []

    def stuck_mail(*args):
        calls.append(args)
        started.set()
        released_by_test.append(release.wait(timeout=5))

    monkeypatch.setattr(notify, "enqueue_order_email", stuck_mail)

    r = await server.post(f"/api/orders/{code}/cancel", headers=auth(user_id))
    assert await asyncio.to_thread(started.wait, 5)
    health = await server.get("/api/health")
    release.set()
    while not released_by_test:
        await asyncio.sleep(0.01)

    assert (r.status_code, r.json()["code"]) == (409, "order_already_paid")
    assert health.status_code == 200
    # False would mean the mail timed out before the test got its answers.
    assert released_by_test == [True]
    assert calls == [(order_id, "order_paid")]
    assert (await order_state(session_factory, order_id))[:2] == ("paid", "paid")
