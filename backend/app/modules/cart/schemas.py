from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, Field

MAX_ITEM_QUANTITY = 99
MAX_MERGE_ITEMS = 100
MAX_ID = 2**63 - 1  # BIGINT

Id = Annotated[int, Field(ge=1, le=MAX_ID)]
Quantity = Annotated[int, Field(ge=1, le=MAX_ITEM_QUANTITY)]


class ErrorBody(BaseModel):
    """The API's common error shape (see `ApiError`); documents error responses.

    Same model as `ErrorBody` in catalog/schemas.py of #30: keep one once both are merged.
    """

    code: str
    message: str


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
    variant_id: Id
    quantity: Quantity


class UpdateItemIn(BaseModel):
    quantity: Quantity


class MergeLineIn(BaseModel):
    variant_id: Id
    quantity: Quantity


class MergeIn(BaseModel):
    items: list[MergeLineIn] = Field(max_length=MAX_MERGE_ITEMS)


class AdjustmentReason(StrEnum):
    unavailable = "unavailable"
    out_of_stock = "out_of_stock"
    quantity_reduced = "quantity_reduced"


class Adjustment(BaseModel):
    """A guest line the merge could not take in full; `quantity` is what the cart now holds."""

    variant_id: int
    requested: int
    quantity: int
    reason: AdjustmentReason


class MergeOut(BaseModel):
    cart: CartOut
    adjustments: list[Adjustment]
