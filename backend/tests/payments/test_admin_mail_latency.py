"""The mails an admin change queues must not delay the answer or stall other requests (#66).
Real uvicorn server, as in the webhook latency tests."""

import asyncio
import threading

import pytest

from app.main import app
from app.modules.orders import notify
from tests.orders.admin_helpers import make_admin
from tests.orders.conftest import ADDRESS, auth, payments  # noqa: F401

from .conftest import insert_order, make_user, order_with_session
from .test_webhook_mail_latency import server  # noqa: F401  (fixture found by name)


@pytest.mark.parametrize(
    ("status", "expected", "kind"),
    [("shipping", 200, "order_status_changed"), ("cancelled", 409, "order_paid")],
)
async def test_slow_mail_does_not_hold_the_answer_or_other_requests(
    server,  # noqa: F811
    session_factory,
    payments,  # noqa: F811
    monkeypatch,
    status,
    expected,
    kind,
):
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    admin = await make_admin(session_factory)
    user_id = await make_user(session_factory)
    if status == "shipping":
        order_id = await insert_order(
            session_factory, user_id, status="processing", address=ADDRESS
        )
    else:  # the customer has paid; the webhook has not arrived yet
        order_id = await order_with_session(
            session_factory, user_id, "cs_test_slow_admin", address=ADDRESS
        )
        payments.open_session("cs_test_slow_admin", order_id, 1_150_000)
        payments.pay("cs_test_slow_admin")
    release, started = threading.Event(), threading.Event()
    calls: list[tuple] = []
    released_by_test: list[bool] = []

    def stuck_mail(*args):
        calls.append(args)
        started.set()
        released_by_test.append(release.wait(timeout=5))

    monkeypatch.setattr(notify, "enqueue_order_email", stuck_mail)

    r = await server.patch(
        f"/api/admin/orders/{order_id}/status", json={"status": status}, headers=auth(admin)
    )
    assert await asyncio.to_thread(started.wait, 5)
    health = await server.get("/api/health")
    release.set()
    while not released_by_test:
        await asyncio.sleep(0.01)

    assert r.status_code == expected, r.text
    assert health.status_code == 200
    # False would mean the mail timed out before the test got its answers.
    assert released_by_test == [True]
    assert calls == [(order_id, kind)]
