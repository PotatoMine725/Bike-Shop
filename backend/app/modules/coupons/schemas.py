from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field

from app.modules.coupons.pricing import normalize_code

MAX_AMOUNT = 10**12  # VND
MAX_USES = 1_000_000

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


def _new_code(raw: str) -> str:
    code = normalize_code(raw)
    if code is None:
        raise ValueError("must be 3 to 32 characters: A-Z, 0-9, _ or -")
    return code


def _storable(moment: datetime) -> datetime:
    """Rejects moments at the edges of the calendar, which have no UTC form to store."""
    try:
        moment.astimezone(UTC)
    except OverflowError:
        raise ValueError("is out of range") from None
    return moment


Code = Annotated[str, AfterValidator(_new_code)]
Amount = Annotated[int, Field(ge=1, le=MAX_AMOUNT)]
MinOrder = Annotated[int, Field(ge=0, le=MAX_AMOUNT)]
MaxUses = Annotated[int, Field(ge=1, le=MAX_USES)]
Moment = Annotated[AwareDatetime, AfterValidator(_storable)]


class CouponCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Code
    type: CouponType
    value: Amount  # percentage (1-100), or VND
    min_order: MinOrder = 0
    max_uses: MaxUses | None = None
    is_active: bool = True
    starts_at: Moment | None = None
    expires_at: Moment | None = None


class CouponPatch(BaseModel):
    """Only the fields that are sent change (`exclude_unset`). Null clears `max_uses`,
    `starts_at` and `expires_at`; for the other fields None is just the unused default."""

    model_config = ConfigDict(extra="forbid")

    type: CouponType = Field(default=None)
    value: Amount = Field(default=None)
    min_order: MinOrder = Field(default=None)
    is_active: bool = Field(default=None)
    max_uses: MaxUses | None = None
    starts_at: Moment | None = None
    expires_at: Moment | None = None


class CouponOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    type: CouponType
    value: int
    min_order: int
    max_uses: int | None
    used_count: int
    is_active: bool
    starts_at: datetime | None
    expires_at: datetime | None
    created_at: datetime


class CouponPage(BaseModel):
    items: list[CouponOut]
    page: int
    page_size: int
    total: int
