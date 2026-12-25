"""`PATCH /api/admin/orders/{id}/status`: the delivery moves (#66, AC45)."""

import pytest

from app.core.config import Settings, get_settings
from app.main import app
from app.modules.orders import notify
from app.modules.payments.deps import get_optional_payment_provider

from .admin_helpers import admin_api, make_admin  # noqa: F401
from .conftest import ADDRESS, auth, count, fetch_all, insert_order, make_user


@pytest.fixture
def mails(monkeypatch) -> list[tuple[int, str]]:
    queued: list[tuple[int, str]] = []
    monkeypatch.setattr(notify, "enqueue_order_email", lambda o, k: queued.append((o, k)))
    return queued


@pytest.fixture
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


async def _order(session_factory, status: str) -> int:
    user_id = await make_user(session_factory)
    return await insert_order(session_factory, user_id, status=status, address=ADDRESS)


async def _patch(admin_api, admin: str, order_id: int, body: dict):  # noqa: F811
    return await admin_api.patch(
        f"/api/admin/orders/{order_id}/status", json=body, headers=auth(admin)
    )


async def test_full_path(admin_api, session_factory, admin, mails):  # noqa: F811
    order_id = await _order(session_factory, "paid")

    for status in ("processing", "shipping", "delivered"):
        r = await _patch(admin_api, admin, order_id, {"status": status})
        assert (r.status_code, r.json().get("status")) == (200, status), r.text

    assert await fetch_all(
        session_factory, "SELECT to_status, changed_by FROM order_status_history ORDER BY id"
    ) == [("processing", admin), ("shipping", admin), ("delivered", admin)]
    assert mails == [(order_id, "order_status_changed")] * 2


@pytest.mark.parametrize(
    ("current", "target"),
    [
        ("paid", "shipping"),
        ("paid", "delivered"),
        ("processing", "delivered"),
        ("delivered", "processing"),
        ("cancelled", "processing"),
        ("refunding", "shipping"),
        ("pending_payment", "processing"),
    ],
)
async def test_wrong_move_is_409(
    admin_api,  # noqa: F811
    session_factory,
    admin,
    mails,
    current,
    target,
):
    order_id = await _order(session_factory, current)

    r = await _patch(admin_api, admin, order_id, {"status": target})

    assert r.status_code == 409
    assert r.json()["code"] == "invalid_status_transition"
    assert await fetch_all(session_factory, "SELECT status FROM orders") == [(current,)]
    assert await count(session_factory, "order_status_history") == 0
    assert mails == []


async def test_message_names_both_statuses(admin_api, session_factory, admin):  # noqa: F811
    order_id = await _order(session_factory, "paid")

    r = await _patch(admin_api, admin, order_id, {"status": "delivered"})

    assert r.json()["message"] == 'Không thể chuyển đơn từ "Đã thanh toán" sang "Đã giao".'


async def test_same_status_message(admin_api, session_factory, admin):  # noqa: F811
    order_id = await _order(session_factory, "processing")

    r = await _patch(admin_api, admin, order_id, {"status": "processing"})

    assert r.status_code == 409
    assert r.json()["message"] == 'Đơn đã ở trạng thái "Đang xử lý".'


@pytest.mark.parametrize(
    "body",
    [
        {"status": "paid"},
        {"status": "refunded"},
        {"status": "pending_payment"},
        {"status": "xyz"},
        {},
        {"status": "processing", "note": "x"},
    ],
)
async def test_bad_body_is_422(admin_api, session_factory, admin, body):  # noqa: F811
    order_id = await _order(session_factory, "paid")

    r = await _patch(admin_api, admin, order_id, body)

    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"


async def test_unknown_order_is_404(admin_api, admin):  # noqa: F811
    r = await _patch(admin_api, admin, 999, {"status": "processing"})

    assert r.status_code == 404
    assert r.json()["code"] == "order_not_found"


async def test_moving_works_without_stripe_key(admin_api, session_factory, admin):  # noqa: F811
    order_id = await _order(session_factory, "paid")
    app.dependency_overrides.pop(get_optional_payment_provider, None)
    app.dependency_overrides[get_settings] = lambda: Settings(stripe_secret_key="")
    try:
        r = await _patch(admin_api, admin, order_id, {"status": "processing"})
    finally:
        app.dependency_overrides.pop(get_settings)

    assert r.status_code == 200, r.text
