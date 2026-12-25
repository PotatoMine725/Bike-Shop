"""Shapes of the admin catalog API. Unlike the public ones, they also cover hidden products and
products without variants."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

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
