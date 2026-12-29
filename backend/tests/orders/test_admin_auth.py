"""Every `/api/admin/orders` endpoint needs the admin role (#66, AC42)."""

import pytest

from .admin_helpers import admin_api  # noqa: F401
from .conftest import ADDRESS, auth, count, fetch_all, insert_order, make_user

ENDPOINTS = [
    ("GET", "/api/admin/orders", None),
    ("GET", "/api/admin/orders/{id}", None),
    ("PATCH", "/api/admin/orders/{id}/status", {"status": "processing"}),
    ("POST", "/api/admin/orders/{id}/refund", None),
]


@pytest.fixture
async def order_id(session_factory) -> int:
    user_id = await make_user(session_factory)
    return await insert_order(session_factory, user_id, status="paid", address=ADDRESS)


@pytest.mark.parametrize(("method", "path", "body"), ENDPOINTS)
async def test_no_token_is_401(admin_api, order_id, method, path, body):  # noqa: F811
    r = await admin_api.request(method, path.format(id=order_id), json=body)

    assert r.status_code == 401
    assert r.json()["code"] == "unauthorized"


@pytest.mark.parametrize(("method", "path", "body"), ENDPOINTS)
async def test_customer_is_403(
    admin_api,  # noqa: F811
    session_factory,
    order_id,
    method,
    path,
    body,
):
    customer = await make_user(session_factory)

    r = await admin_api.request(method, path.format(id=order_id), json=body, headers=auth(customer))

    assert r.status_code == 403
    assert r.json()["code"] == "forbidden"
    assert await fetch_all(session_factory, "SELECT status FROM orders") == [("paid",)]
    assert await count(session_factory, "order_status_history") == 0
