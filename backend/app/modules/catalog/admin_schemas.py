"""Shapes of the admin catalog API. Unlike the public ones, they also cover hidden products and
products without variants."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    field_validator,
    model_validator,
)

MAX_ID = 2**63 - 1
MAX_PRICE = 1_000_000_000  # VND
MAX_STOCK = 1_000_000
MAX_WEIGHT_G = 1_000_000
MAX_SKU_LENGTH = 64
MAX_IMAGES = 10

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


def _upper_sku(sku: str) -> str:
    """Upper case makes `abc-1` and `ABC-1` one SKU. It can lengthen the text ("ß" → "SS")."""
    sku = sku.upper()
    if len(sku) > MAX_SKU_LENGTH:
        raise ValueError(f"must have at most {MAX_SKU_LENGTH} characters")
    return sku


Sku = Annotated[str, Field(min_length=1, max_length=MAX_SKU_LENGTH), AfterValidator(_upper_sku)]
Price = Annotated[int, Field(ge=1, le=MAX_PRICE)]
Stock = Annotated[int, Field(ge=0, le=MAX_STOCK)]
Weight = Annotated[int, Field(ge=0, le=MAX_WEIGHT_G)]
# Checkout joins the values with " / " into `order_items.variant_label` (200 characters):
# 5 values of 36 characters make 192.
Attributes = Annotated[
    dict[
        Annotated[str, Field(min_length=1, max_length=30)],
        Annotated[str, Field(min_length=1, max_length=36)],
    ],
    Field(max_length=5),
]


class AdminVariantCreate(AdminInput):
    product_id: Id
    sku: Sku
    price: Price
    attributes: Attributes = {}
    compare_at_price: Price | None = None
    stock: Stock = 0
    weight_g: Weight | None = None


class AdminVariantPatch(AdminInput):
    """Like `AdminProductPatch`, but null clears `compare_at_price` and `weight_g`.
    `stock` needs `expected_stock`, the stock the admin saw: an order may have changed it."""

    sku: Sku = Field(default=None)
    price: Price = Field(default=None)
    attributes: Attributes = Field(default=None)
    compare_at_price: Price | None = None
    stock: Stock = Field(default=None)
    # The current stock can be above MAX_STOCK (returned orders): INTEGER range.
    expected_stock: int = Field(default=None, ge=0, le=2**31 - 1)
    weight_g: Weight | None = None


class AdminImageInput(AdminInput):
    """A kept image is named by `id`; a new one by the `url` that the upload returned."""

    id: Id | None = None
    url: Annotated[str, Field(max_length=500)] | None = None
    variant_id: Id | None = None

    @model_validator(mode="after")
    def _id_or_url(self):
        if (self.id is None) == (self.url is None):
            raise ValueError("send exactly one of id and url")
        return self


class AdminImagesPut(AdminInput):
    """The whole list, in order; an image that is left out is removed from the product."""

    images: Annotated[list[AdminImageInput], Field(max_length=MAX_IMAGES)]

    @field_validator("images")
    @classmethod
    def _no_repeated_id(cls, images: list[AdminImageInput]) -> list[AdminImageInput]:
        ids = [image.id for image in images if image.id is not None]
        if len(ids) != len(set(ids)):
            raise ValueError("an id is repeated")
        return images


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


class UploadOut(BaseModel):
    url: str
    width: int
    height: int


class AdminImagesOut(BaseModel):
    images: list[AdminImageOut]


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
