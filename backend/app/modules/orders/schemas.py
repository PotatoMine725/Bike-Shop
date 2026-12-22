from datetime import datetime

from pydantic import BaseModel


class ShippingAddress(BaseModel):
    recipient: str
    phone: str
    line: str
    ward: str
    district: str | None = None
    province: str


class CheckoutIn(BaseModel):
    contact_email: str
    shipping_address: ShippingAddress
    note: str | None = None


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
