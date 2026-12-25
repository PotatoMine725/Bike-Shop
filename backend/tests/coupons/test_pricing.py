from datetime import UTC, datetime, timedelta

import pytest

from app.modules.chatbot.errors import ApiError
from app.modules.coupons.pricing import check_coupon, compute_discount, normalize_code

from .conftest import make_coupon

NOW = datetime(2026, 12, 25, 12, tzinfo=UTC)
TICK = timedelta(microseconds=1)


def _check(coupon, *, subtotal: int = 1_000_000, now: datetime = NOW) -> int:
    return check_coupon(coupon, subtotal=subtotal, now=now)


def _rejection(coupon, **kwargs) -> tuple[int, str]:
    with pytest.raises(ApiError) as e:
        _check(coupon, **kwargs)
    return e.value.status, e.value.code


@pytest.mark.parametrize(
    ("coupon_type", "value", "subtotal", "expected"),
    [
        ("percent", 10, 38_500_000, 3_850_000),
        ("percent", 15, 99_999, 14_999),
        ("percent", 10, 9, 0),
        ("fixed", 500_000, 300_000, 300_000),
        ("percent", 100, 300_000, 300_000),
        ("percent", 33, 1_000_000_000_000, 330_000_000_000),
    ],
)
def test_compute_discount(coupon_type, value, subtotal, expected):
    result = compute_discount(coupon_type, value, subtotal)
    assert result == expected
    assert type(result) is int


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (" sale10 ", "SALE10"),
        ("tet_2027-a", "TET_2027-A"),
        ("ab", None),
        ("mã10", None),
        ("A B C", None),
        ("SALE\x00", None),
        ("SALE10\nX", None),
        ("A" * 33, None),
    ],
)
def test_normalize_code(raw, expected):
    assert normalize_code(raw) == expected


def test_check_returns_discount():
    assert _check(make_coupon(value=10), subtotal=38_500_000) == 3_850_000


def test_time_window_boundaries():
    start = datetime(2026, 12, 25, tzinfo=UTC)
    end = datetime(2026, 12, 31, tzinfo=UTC)
    coupon = make_coupon(starts_at=start, expires_at=end)

    assert _check(coupon, now=start) == 100_000
    assert _rejection(coupon, now=start - TICK) == (400, "coupon_not_started")
    assert _check(coupon, now=end - TICK) == 100_000
    assert _rejection(coupon, now=end) == (400, "coupon_expired")


def test_time_window_compares_across_timezones():
    coupon = make_coupon(expires_at=datetime.fromisoformat("2027-01-01T00:00+07:00"))

    assert _check(coupon, now=datetime.fromisoformat("2026-12-31T16:59:59+00:00")) == 100_000
    assert _rejection(coupon, now=datetime.fromisoformat("2026-12-31T17:00:00+00:00")) == (
        400,
        "coupon_expired",
    )


def test_min_order_boundary():
    coupon = make_coupon(min_order=5_000_000)

    assert _check(coupon, subtotal=5_000_000) == 500_000
    with pytest.raises(ApiError) as e:
        _check(coupon, subtotal=4_999_999)
    assert (e.value.status, e.value.code) == (400, "coupon_min_order_not_met")
    assert e.value.message == "Đơn hàng cần tối thiểu 5.000.000đ để dùng mã này."


def test_usage_limit():
    for used in (1, 2):
        coupon = make_coupon(max_uses=1, used_count=used)
        assert _rejection(coupon) == (409, "coupon_exhausted")
    assert _check(make_coupon(max_uses=None, used_count=10**6)) == 100_000
    assert _check(make_coupon(max_uses=2, used_count=1)) == 100_000


def test_inactive_coupon_is_not_found():
    assert _rejection(make_coupon(is_active=False)) == (404, "coupon_not_found")


def test_first_failing_rule_wins():
    expired = {"expires_at": NOW - timedelta(days=1)}
    used_up = {"max_uses": 1, "used_count": 1}
    too_small = {"min_order": 5_000_000}

    assert _rejection(make_coupon(is_active=False, **expired)) == (404, "coupon_not_found")
    assert _rejection(make_coupon(**expired, **used_up)) == (400, "coupon_expired")
    assert _rejection(make_coupon(**used_up, **too_small)) == (409, "coupon_exhausted")
