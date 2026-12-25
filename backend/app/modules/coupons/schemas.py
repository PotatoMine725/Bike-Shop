from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MAX_AMOUNT = 10**12  # VND

CouponType = Literal["percent", "fixed"]


class CouponValidateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=1, max_length=64)
    # Only for the preview: checkout computes the subtotal from DB prices.
    subtotal: int = Field(ge=1, le=MAX_AMOUNT)


class CouponQuoteOut(BaseModel):
    code: str
    type: CouponType
    value: int
    subtotal: int
    discount: int
    subtotal_after_discount: int
