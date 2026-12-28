"""Coupon rules. Pure: no DB and no clock, so validate, quote and checkout agree."""

import re
from datetime import datetime

from app.modules.chatbot.errors import ApiError
from app.modules.coupons.models import Coupon

_CODE = re.compile(r"[A-Z0-9_-]{3,32}")


def normalize_code(raw: str) -> str | None:
    """The stored form of a code typed by a person; None if no coupon can have it."""
    code = raw.strip().upper()
    return code if _CODE.fullmatch(code) else None


def not_found() -> ApiError:
    """Unknown, malformed and switched-off codes look the same to the customer."""
    return ApiError(404, "coupon_not_found", "Mã giảm giá không tồn tại.")


def exhausted() -> ApiError:
    return ApiError(409, "coupon_exhausted", "Mã giảm giá đã hết lượt sử dụng.")


def compute_discount(coupon_type: str, value: int, subtotal: int) -> int:
    """Whole VND, rounded down, never more than the subtotal (shipping is not discounted)."""
    discount = subtotal * value // 100 if coupon_type == "percent" else value
    return min(discount, subtotal)


def check_coupon(coupon: Coupon, *, subtotal: int, now: datetime) -> int:
    """Returns the discount, or raises the first rule the coupon fails. `now` is aware."""
    if not coupon.is_active:
        raise not_found()
    if coupon.starts_at is not None and now < coupon.starts_at:
        raise ApiError(400, "coupon_not_started", "Mã giảm giá chưa đến thời gian sử dụng.")
    if coupon.expires_at is not None and now >= coupon.expires_at:
        raise ApiError(400, "coupon_expired", "Mã giảm giá đã hết hạn.")
    if coupon.max_uses is not None and coupon.used_count >= coupon.max_uses:
        raise exhausted()
    if subtotal < coupon.min_order:
        minimum = f"{coupon.min_order:,}".replace(",", ".")
        raise ApiError(
            400,
            "coupon_min_order_not_met",
            f"Đơn hàng cần tối thiểu {minimum}đ để dùng mã này.",
        )
    return compute_discount(coupon.type, coupon.value, subtotal)
