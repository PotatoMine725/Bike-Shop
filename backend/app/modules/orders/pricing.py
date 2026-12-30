"""Order amounts. Pure functions: no DB access, shared by quote and checkout."""

from dataclasses import dataclass
from typing import Any

from app.modules.chatbot.errors import ApiError

# Shipping policy promised to customers in the chatbot KB (faq/phi-van-chuyen.md).
FREE_SHIPPING_FROM = 5_000_000
BIKE_SHIPPING_FEE = 150_000
SMALL_ITEM_SHIPPING_FEE = 30_000
# Rough safe value for Stripe's ~0.5 USD minimum charge; not checked for VND yet.
MIN_ORDER_TOTAL = 20_000


@dataclass(frozen=True)
class PricedLine:
    unit_price: int  # read from product_variants in the same transaction
    quantity: int
    product_type: str  # bike | part | accessory


@dataclass(frozen=True)
class OrderAmounts:
    subtotal: int
    discount: int
    shipping_fee: int
    total: int


def shipping_fee(lines: list[PricedLine], subtotal: int) -> int:
    """One fee per order. The free threshold uses the subtotal before any discount."""
    if subtotal >= FREE_SHIPPING_FROM:
        return 0
    if any(line.product_type == "bike" for line in lines):
        return BIKE_SHIPPING_FEE
    return SMALL_ITEM_SHIPPING_FEE


def subtotal_of(lines: list[PricedLine]) -> int:
    return sum(line.unit_price * line.quantity for line in lines)


def price_order(lines: list[PricedLine], *, discount: int = 0) -> OrderAmounts:
    subtotal = subtotal_of(lines)
    fee = shipping_fee(lines, subtotal)
    total = subtotal - discount + fee
    if total < MIN_ORDER_TOTAL:
        raise ApiError(409, "order_total_too_low", "Tổng đơn hàng phải từ 20.000đ.")
    return OrderAmounts(subtotal=subtotal, discount=discount, shipping_fee=fee, total=total)


def variant_label(attributes: dict[str, Any]) -> str:
    """`size`, then `color`, then the other attributes by key, joined by " / " (e.g. "M / Xám")."""
    keys = [k for k in ("size", "color") if k in attributes]
    keys += sorted(k for k in attributes if k not in ("size", "color"))
    return " / ".join(str(attributes[k]) for k in keys)
