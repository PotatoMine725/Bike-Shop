from enum import StrEnum

from pydantic import BaseModel


class LineStatus(StrEnum):
    ok = "ok"
    insufficient_stock = "insufficient_stock"
    out_of_stock = "out_of_stock"
    unavailable = "unavailable"


class CartItemOut(BaseModel):
    id: int
    variant_id: int
    sku: str
    attributes: dict[str, str]
    product_id: int
    product_slug: str
    product_name: str
    image_url: str | None
    unit_price: int
    compare_at_price: int | None
    quantity: int
    stock: int
    line_total: int
    status: LineStatus


class CartOut(BaseModel):
    items: list[CartItemOut]
    total_quantity: int
    subtotal: int


class AddItemIn(BaseModel):
    variant_id: int
    quantity: int


class UpdateItemIn(BaseModel):
    quantity: int


class MergeLineIn(BaseModel):
    variant_id: int
    quantity: int


class MergeIn(BaseModel):
    items: list[MergeLineIn]


class MergeOut(BaseModel):
    cart: CartOut
    adjustments: list
