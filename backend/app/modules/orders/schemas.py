import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator

from app.modules.auth.schemas import EMAIL_PATTERN
from app.modules.catalog.admin_schemas import reject_nul

PHONE_PATTERN = r"^(0|\+84)\d{9,10}$"
_PHONE_SEPARATORS = re.compile(r"[\s.\-]")


def _normalize_phone(value: object) -> object:
    """`0901 234 567`, `0901.234.567`, `0901-234-567` → `0901234567` (stored like that)."""
    return _PHONE_SEPARATORS.sub("", value) if isinstance(value, str) else value


Phone = Annotated[str, BeforeValidator(_normalize_phone), Field(pattern=PHONE_PATTERN)]

# Request bodies refuse unknown fields: a client sending `price`, `total`, `items` or
# `discount` gets a 422 instead of silently believing they were used. Strings are trimmed.
_STRICT = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _text(max_length: int) -> type[str]:
    return Annotated[str, Field(min_length=1, max_length=max_length)]


class ShippingAddress(BaseModel):
    """Stored as JSONB on the order (no address book yet). `district` is optional: many
    provinces dropped that level in 2025."""

    model_config = _STRICT

    recipient: _text(100)
    phone: Phone
    line: _text(255)
    ward: _text(100)
    district: Annotated[str, Field(max_length=100)] | None = None
    province: _text(100)

    _no_nul = field_validator("recipient", "line", "ward", "district", "province", mode="before")(
        reject_nul
    )


class CheckoutIn(BaseModel):
    model_config = _STRICT

    contact_email: Annotated[str, Field(max_length=254, pattern=EMAIL_PATTERN)]
    shipping_address: ShippingAddress
    note: Annotated[str, Field(max_length=500)] | None = None
    coupon_code: _text(64) | None = None

    # Not "*": a coupon code with a NUL answers 404 `coupon_not_found`, like any unknown code.
    _no_nul = field_validator("note", mode="before")(reject_nul)


class QuoteIn(BaseModel):
    """The quote is for the current cart, so the only choice is a coupon. Unknown fields → 422."""

    model_config = _STRICT

    coupon_code: _text(64) | None = None


class QuoteOut(BaseModel):
    subtotal: int
    discount: int
    shipping_fee: int
    total: int


class OrderItemOut(BaseModel):
    variant_id: int | None
    sku: str
    product_name: str
    variant_label: str
    unit_price: int
    quantity: int
    line_total: int


class HistoryOut(BaseModel):
    from_status: str | None
    to_status: str
    created_at: datetime


class PaymentOut(BaseModel):
    status: str
    checkout_url: str | None
    paid_at: datetime | None


class OrderOut(BaseModel):
    code: str
    status: str
    created_at: datetime
    expires_at: datetime
    subtotal: int
    discount: int
    shipping_fee: int
    total: int
    contact_email: str
    shipping_address: ShippingAddress
    note: str | None
    items: list[OrderItemOut]
    history: list[HistoryOut]
    payment: PaymentOut


class OrderSummaryOut(BaseModel):
    code: str
    status: str
    total: int
    item_count: int  # total quantity
    created_at: datetime


class OrderListOut(BaseModel):
    items: list[OrderSummaryOut]
    page: int
    page_size: int
    total: int


class AdminOrderItemOut(OrderItemOut):
    id: int


class AdminHistoryOut(HistoryOut):
    changed_by: str | None  # username; None = the system


class AdminUserOut(BaseModel):
    id: str
    username: str
    email: str | None


class AdminPaymentOut(BaseModel):
    status: str
    review_reason: str | None
    stripe_payment_intent_id: str | None
    stripe_refund_id: str | None
    paid_at: datetime | None
    refunded_at: datetime | None


class AdminOrderOut(BaseModel):
    """`OrderOut` for the shop: adds the ids, the customer and who made each change; no payment
    link."""

    id: int
    user: AdminUserOut
    code: str
    status: str
    created_at: datetime
    expires_at: datetime
    subtotal: int
    discount: int
    shipping_fee: int
    total: int
    contact_email: str
    shipping_address: ShippingAddress
    note: str | None
    items: list[AdminOrderItemOut]
    history: list[AdminHistoryOut]
    payment: AdminPaymentOut


class AdminOrderSummaryOut(BaseModel):
    id: int
    code: str
    created_at: datetime
    status: str
    payment_status: str
    total: int
    contact_email: str
    recipient: str


class AdminOrderListOut(BaseModel):
    items: list[AdminOrderSummaryOut]
    page: int
    page_size: int
    total: int


class AdminStatusIn(BaseModel):
    model_config = _STRICT

    status: Literal["processing", "shipping", "delivered", "cancelled"]
