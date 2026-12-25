"""Shapes of the admin catalog API. Unlike the public ones, they also cover hidden products and
products without variants."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, field_validator

MAX_ID = 2**63 - 1

ProductType = Literal["bike", "part", "accessory"]


def reject_nul(value: Any) -> Any:
    """Postgres cannot store U+0000, in text nor in JSONB. Also looks inside lists and dicts."""
    if isinstance(value, str) and "\x00" in value:
        raise ValueError("must not contain NUL characters")
    if isinstance(value, dict):
        reject_nul([*value.keys(), *value.values()])
    if isinstance(value, list):
        for item in value:
            reject_nul(item)
    return value


Id = Annotated[int, Field(ge=1, le=MAX_ID)]
Name = Annotated[str, Field(min_length=1, max_length=200)]
Slug = Annotated[str, Field(min_length=1, max_length=200, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
Description = Annotated[str, Field(max_length=20_000)]
SpecText = Annotated[str, Field(max_length=500)]
SpecNumber = Annotated[float, Field(strict=True, allow_inf_nan=False)]
SpecValue = StrictBool | StrictInt | SpecNumber | SpecText | list[SpecText]
Specs = Annotated[
    dict[Annotated[str, Field(min_length=1, max_length=100)], SpecValue], Field(max_length=50)
]


class AdminInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    _no_nul = field_validator("*", mode="before")(reject_nul)


class AdminProductCreate(AdminInput):
    name: Name
    slug: Slug
    type: ProductType
    category_id: Id
    brand_id: Id
    description: Description = ""
    specs: Specs = {}
    is_active: bool = False


class AdminProductPatch(AdminInput):
    """Only the fields that are sent change (`exclude_unset`). None is just the unused default:
    an explicit null is rejected. `specs` replaces the whole object."""

    name: Name = Field(default=None)
    slug: Slug = Field(default=None)
    type: ProductType = Field(default=None)
    category_id: Id = Field(default=None)
    brand_id: Id = Field(default=None)
    description: Description = Field(default=None)
    specs: Specs = Field(default=None)
    is_active: bool = Field(default=None)


class AdminCategoryOut(BaseModel):
    id: int
    name: str
    slug: str
    parent_id: int | None
    type: ProductType | None


class AdminVariantOut(BaseModel):
    id: int
    product_id: int
    sku: str
    attributes: dict[str, str]
    price: int
    compare_at_price: int | None
    stock: int
    weight_g: int | None


class AdminImageOut(BaseModel):
    id: int
    url: str
    variant_id: int | None
    sort_order: int


class AdminProductSummaryOut(BaseModel):
    id: int
    name: str
    slug: str
    type: ProductType
    category_id: int
    category_name: str
    brand_id: int
    brand_name: str
    min_price: int
    stock: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AdminProductPage(BaseModel):
    items: list[AdminProductSummaryOut]
    page: int
    page_size: int
    total: int


class AdminProductOut(AdminProductSummaryOut):
    description: str
    specs: dict[str, Any]
    variants: list[AdminVariantOut]
    images: list[AdminImageOut]
