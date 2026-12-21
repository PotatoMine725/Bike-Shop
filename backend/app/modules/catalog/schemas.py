"""API shapes. They extend the chatbot's `ProductSummary` / `ProductDetail` so the service can
return them from the `CatalogService` Protocol unchanged."""

from enum import StrEnum

from pydantic import BaseModel

from app.modules.chatbot.services import ProductDetail, ProductSummary


class ProductSort(StrEnum):
    newest = "newest"
    price_asc = "price_asc"
    price_desc = "price_desc"


class ErrorBody(BaseModel):
    """The API's common error shape (see `ApiError`); used to document error responses."""

    code: str
    message: str


class ProductListItem(ProductSummary):
    brand_slug: str
    category_slug: str


class ProductPage(BaseModel):
    items: list[ProductListItem]
    page: int
    page_size: int
    total: int


class ProductImageOut(BaseModel):
    url: str
    variant_id: int | None = None


class ProductDetailOut(ProductDetail):
    brand_slug: str
    category_slug: str
    images: list[ProductImageOut]


class CategoryNode(BaseModel):
    id: int
    name: str
    slug: str
    children: list["CategoryNode"] = []


class BrandOut(BaseModel):
    id: int
    name: str
    slug: str
    logo_url: str | None = None
