"""Shapes of the admin catalog API. Unlike the public ones, they also cover hidden products and
products without variants."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

MAX_ID = 2**63 - 1

ProductType = Literal["bike", "part", "accessory"]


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


class AdminProductOut(AdminProductSummaryOut):
    description: str
    specs: dict[str, Any]
    variants: list[AdminVariantOut]
    images: list[AdminImageOut]
