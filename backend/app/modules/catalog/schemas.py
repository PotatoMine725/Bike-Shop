"""API shapes. They extend the chatbot's `ProductSummary` / `ProductDetail` so the service can
return them from the `CatalogService` Protocol unchanged."""

from enum import StrEnum

from pydantic import BaseModel

from app.modules.chatbot.services import ProductDetail, ProductSummary


class ProductSort(StrEnum):
    newest = "newest"
    price_asc = "price_asc"
    price_desc = "price_desc"


# PostgreSQL text cannot hold a NUL byte: the query would fail instead of matching nothing.
NO_NUL = r"^[^\x00]*$"


class ErrorBody(BaseModel):
    """The API's common error shape (see `ApiError`); used to document error responses."""

    code: str
    message: str


def error_responses(**codes: str) -> dict[int | str, dict]:
    """OpenAPI error responses, e.g. `error_responses(e404="product_not_found")`."""
    return {
        int(status[1:]): {"model": ErrorBody, "description": f"`code`: {names}"}
        for status, names in codes.items()
    }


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
