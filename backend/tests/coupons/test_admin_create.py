"""`POST /api/admin/coupons` (AC14-AC16)."""

from datetime import datetime

import pytest

from .conftest import coupon_rows

URL = "/api/admin/coupons"
TET = {
    "code": "tet2027",
    "type": "fixed",
    "value": 500_000,
    "min_order": 5_000_000,
    "max_uses": 100,
    "starts_at": "2026-12-25T00:00:00+07:00",
    "expires_at": "2027-01-01T00:00:00+07:00",
    "is_active": True,
}
REQUIRED = {"code": "SALE10", "type": "percent", "value": 10}


async def test_create_normalizes_code_and_returns_coupon(api, admin):
    r = await api.post(URL, json={**TET, "code": " tet2027 "}, headers=admin)

    assert r.status_code == 201, r.text
    body = r.json()
    assert isinstance(body.pop("id"), int)
    assert datetime.fromisoformat(body.pop("created_at")).tzinfo is not None
    for field in ("starts_at", "expires_at"):
        assert datetime.fromisoformat(body.pop(field)) == datetime.fromisoformat(TET[field])
    assert body == {
        "code": "TET2027",
        "type": "fixed",
        "value": 500_000,
        "min_order": 5_000_000,
        "max_uses": 100,
        "used_count": 0,
        "is_active": True,
    }


async def test_create_defaults(api, admin):
    r = await api.post(URL, json=REQUIRED, headers=admin)

    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["min_order"], body["used_count"], body["is_active"]) == (0, 0, True)
    assert (body["max_uses"], body["starts_at"], body["expires_at"]) == (None, None, None)


async def test_create_duplicate_code_conflicts(api, admin, session_factory):
    assert (await api.post(URL, json=TET, headers=admin)).status_code == 201
    before = await coupon_rows(session_factory)

    r = await api.post(URL, json={**TET, "code": "Tet2027"}, headers=admin)

    assert r.status_code == 409
    assert r.json() == {"code": "coupon_code_taken", "message": "Mã giảm giá này đã tồn tại."}
    assert await coupon_rows(session_factory) == before


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"code": "ab"}, "code"),
        ({"code": "A B C"}, "code"),
        ({"code": "SALE\x00"}, "code"),
        ({"code": "A" * 33}, "code"),
        ({"type": "free"}, "type"),
        ({"value": 0}, "value"),
        ({"value": 101}, "value"),
        ({"type": "fixed", "value": 10**12 + 1}, "value"),
        ({"min_order": -1}, "min_order"),
        ({"min_order": 10**12 + 1}, "min_order"),
        ({"max_uses": 0}, "max_uses"),
        ({"max_uses": 1_000_001}, "max_uses"),
        ({"starts_at": "2027-01-01T00:00:00Z", "expires_at": "2027-01-01T00:00:00Z"}, "expires_at"),
        ({"starts_at": "2027-01-02T00:00:00Z", "expires_at": "2027-01-01T00:00:00Z"}, "expires_at"),
        ({"starts_at": "2027-01-01T00:00:00"}, "starts_at"),
        ({"expires_at": "2027-01-01T00:00:00"}, "expires_at"),
        # Cannot be written as UTC: would fail in the driver.
        ({"starts_at": "0001-01-01T00:00:00+07:00"}, "starts_at"),
        ({"expires_at": "9999-12-31T23:00:00-07:00"}, "expires_at"),
        ({"used_count": 0}, "used_count"),
        ({"foo": 1}, "foo"),
    ],
)
async def test_create_rejects_invalid(api, admin, session_factory, change, field):
    r = await api.post(URL, json={**REQUIRED, **change}, headers=admin)

    assert r.status_code == 422, r.text
    assert set(r.json()) == {"code", "message"}
    assert r.json()["code"] == "validation_error"
    assert r.json()["message"].startswith(f"{field}: ")
    assert await coupon_rows(session_factory) == []
