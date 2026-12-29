from datetime import UTC, datetime

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .conftest import add_coupon

MOMENT = datetime(2027, 1, 1, tzinfo=UTC)


@pytest.mark.parametrize(
    ("overrides", "constraint"),
    [
        ({"code": "sale10"}, "ck_coupons_code_upper"),
        ({"type": "bogus"}, "ck_coupons_type"),
        ({"type": "percent", "value": 0}, "ck_coupons_value"),
        ({"type": "percent", "value": 101}, "ck_coupons_value"),
        ({"type": "fixed", "value": 0}, "ck_coupons_value"),
        ({"min_order": -1}, "ck_coupons_min_order"),
        ({"max_uses": 0}, "ck_coupons_max_uses"),
        ({"used_count": -1}, "ck_coupons_used_count"),
        ({"starts_at": MOMENT, "expires_at": MOMENT}, "ck_coupons_period"),
    ],
)
async def test_db_rejects_invalid_rows(session_factory, overrides, constraint):
    with pytest.raises(IntegrityError, match=constraint):
        await add_coupon(session_factory, **overrides)


async def test_db_rejects_duplicate_code(session_factory):
    await add_coupon(session_factory)
    with pytest.raises(IntegrityError, match="uq_coupons_code"):
        await add_coupon(session_factory)


async def test_defaults(session_factory):
    async with session_factory() as s:
        row = (
            await s.execute(
                text(
                    "INSERT INTO coupons (code, type, value) VALUES ('NEW10', 'percent', 10) "
                    "RETURNING min_order, used_count, is_active, max_uses, starts_at, expires_at"
                )
            )
        ).one()
        await s.commit()
    assert tuple(row) == (0, 0, True, None, None, None)
