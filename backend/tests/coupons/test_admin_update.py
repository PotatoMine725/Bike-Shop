"""`PATCH /api/admin/coupons/{id}` (AC18-AC20)."""

import asyncio
from datetime import UTC, datetime

import pytest

from app.modules.coupons.service import redeem_coupon

from .conftest import add_coupon, auth, coupon_rows, make_user, used_count, wait_until_blocked

URL = "/api/admin/coupons"
STARTS = datetime(2026, 1, 1, tzinfo=UTC)
EXPIRES = datetime(2030, 1, 1, tzinfo=UTC)


async def patch(api, admin, coupon_id, body):
    return await api.patch(f"{URL}/{coupon_id}", json=body, headers=admin)


async def test_patch_changes_only_sent_fields(api, admin, session_factory):
    coupon_id = await add_coupon(
        session_factory, max_uses=10, used_count=2, starts_at=STARTS, expires_at=EXPIRES
    )
    before = (await api.get(f"{URL}/{coupon_id}", headers=admin)).json()

    r = await patch(api, admin, coupon_id, {"min_order": 200_000})

    assert r.status_code == 200, r.text
    assert r.json() == {**before, "min_order": 200_000}
    assert (await api.get(f"{URL}/{coupon_id}", headers=admin)).json() == r.json()


async def test_patch_null_clears_limits(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=10, starts_at=STARTS, expires_at=EXPIRES)

    r = await patch(
        api, admin, coupon_id, {"max_uses": None, "starts_at": None, "expires_at": None}
    )

    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["max_uses"], body["starts_at"], body["expires_at"]) == (None, None, None)


@pytest.mark.parametrize(
    "body",
    [
        {"type": None},
        {"value": None},
        {"min_order": None},
        {"is_active": None},
        {"code": "NEW10"},
        {"used_count": 0},
        {"foo": 1},
        {"max_uses": 0},
        {"expires_at": "2027-01-01T00:00:00"},
    ],
)
async def test_patch_rejects(api, admin, session_factory, body):
    coupon_id = await add_coupon(session_factory)
    before = await coupon_rows(session_factory)

    r = await patch(api, admin, coupon_id, body)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error"), r.text
    assert r.json()["message"].startswith(f"{next(iter(body))}: ")
    assert await coupon_rows(session_factory) == before


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"type": "percent"}, "value"),
        ({"expires_at": "2025-12-31T00:00:00Z"}, "expires_at"),
        ({"starts_at": "2031-01-01T00:00:00Z"}, "expires_at"),
    ],
)
async def test_patch_validates_merged_result(api, admin, session_factory, body, field):
    coupon_id = await add_coupon(
        session_factory, type="fixed", value=500_000, starts_at=STARTS, expires_at=EXPIRES
    )
    before = await coupon_rows(session_factory)

    r = await patch(api, admin, coupon_id, body)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error"), r.text
    assert r.json()["message"].startswith(f"{field}: ")
    assert await coupon_rows(session_factory) == before


async def test_patch_max_uses_below_used(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=10, used_count=5)

    low = await patch(api, admin, coupon_id, {"max_uses": 4})
    equal = await patch(api, admin, coupon_id, {"max_uses": 5})

    assert low.status_code == 409
    assert low.json() == {
        "code": "coupon_max_uses_below_used",
        "message": "Số lượt tối đa không được nhỏ hơn số lượt đã dùng.",
    }
    assert (equal.status_code, equal.json()["max_uses"]) == (200, 5)


async def test_patch_waits_for_concurrent_redeem(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=2, used_count=1)

    async with session_factory() as order:
        await redeem_coupon(order, code="SALE10", subtotal=100_000, now=datetime.now(UTC))
        waiting = asyncio.create_task(patch(api, admin, coupon_id, {"max_uses": 1}))
        await wait_until_blocked(session_factory)
        await order.commit()
        r = await asyncio.wait_for(waiting, 30)

    assert (r.status_code, r.json()["code"]) == (409, "coupon_max_uses_below_used")
    assert await used_count(session_factory, coupon_id) == 2


async def test_patch_missing_404(api, admin):
    r = await patch(api, admin, 999, {"is_active": False})

    assert (r.status_code, r.json()["code"]) == (404, "coupon_not_found")


async def test_deactivated_coupon_is_rejected_by_validate(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory)

    assert (await patch(api, admin, coupon_id, {"is_active": False})).status_code == 200
    customer = auth(await make_user(session_factory))
    r = await api.post(
        "/api/coupons/validate", json={"code": "SALE10", "subtotal": 100_000}, headers=customer
    )

    assert (r.status_code, r.json()["code"]) == (404, "coupon_not_found")
