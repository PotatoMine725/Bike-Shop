"""Every `/api/admin/coupons` endpoint needs the admin role (AC13)."""

import pytest

from .conftest import add_coupon, auth, coupon_rows, make_user

NEW_COUPON = {"code": "NEW10", "type": "percent", "value": 10}
ENDPOINTS = [
    ("POST", "/api/admin/coupons", NEW_COUPON),
    ("GET", "/api/admin/coupons", None),
    ("GET", "/api/admin/coupons/{id}", None),
    ("PATCH", "/api/admin/coupons/{id}", {"is_active": False}),
    ("DELETE", "/api/admin/coupons/{id}", None),
]


@pytest.mark.parametrize(("method", "path", "body"), ENDPOINTS)
async def test_admin_endpoints_require_admin(admin_api, session_factory, method, path, body):
    coupon_id = await add_coupon(session_factory)
    customer = auth(await make_user(session_factory))
    before = await coupon_rows(session_factory)

    for headers, expected in (({}, (401, "unauthorized")), (customer, (403, "forbidden"))):
        r = await admin_api.request(method, path.format(id=coupon_id), json=body, headers=headers)
        assert (r.status_code, r.json()["code"]) == expected

    assert await coupon_rows(session_factory) == before
