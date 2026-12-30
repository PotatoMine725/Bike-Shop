"""Shared by the tests of coupons at quote and checkout (#160)."""

from datetime import UTC, datetime, timedelta

from tests.orders.conftest import CHECKOUT_BODY, auth, make_user, put_line

QUOTE_URL = "/api/orders/quote"
CHECKOUT_URL = "/api/orders/checkout"

TOMORROW = datetime.now(UTC) + timedelta(days=1)
YESTERDAY = datetime.now(UTC) - timedelta(days=1)

# (coupon to save, or None for no coupon; code sent; HTTP status; error code), against the
# default cart of 2 x 500.000.
UNUSABLE = [
    (None, "NOPE", 404, "coupon_not_found"),
    (None, "SALE\x00", 404, "coupon_not_found"),
    ({"is_active": False}, "SALE10", 404, "coupon_not_found"),
    ({"starts_at": TOMORROW}, "SALE10", 400, "coupon_not_started"),
    ({"expires_at": YESTERDAY}, "SALE10", 400, "coupon_expired"),
    ({"max_uses": 1, "used_count": 1}, "SALE10", 409, "coupon_exhausted"),
    ({"min_order": 1_000_001}, "SALE10", 400, "coupon_min_order_not_met"),
]
UNUSABLE_IDS = ["unknown", "nul", "inactive", "not_started", "expired", "exhausted", "min_order"]


async def buyer(factory, *lines: tuple[int, int]) -> str:
    """A user whose cart holds `lines` as (variant_id, quantity); returns the user id."""
    user_id = await make_user(factory)
    for variant_id, quantity in lines:
        await put_line(factory, user_id, variant_id, quantity)
    return user_id


def quote(api, user_id: str, code: str | None):
    return api.post(QUOTE_URL, json={"coupon_code": code}, headers=auth(user_id))


def checkout(api, user_id: str, code: str | None):
    body = {**CHECKOUT_BODY, "coupon_code": code}
    return api.post(CHECKOUT_URL, json=body, headers=auth(user_id))
