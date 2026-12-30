"""Seams to other teams' services. The chatbot talks to these Protocols only. Catalog,
product indexing and orders are wired to the real services (the fixture-backed fakes in
`fake_services.py` serve tests and the offline eval)."""

from datetime import datetime
from typing import Any, Protocol

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import async_sessionmaker

from .chunker import ProductIndexView


class ProductIndexSource(Protocol):
    async def get_for_index(self, product_id: int) -> ProductIndexView | None:
        """None when the product does not exist or `is_active` is false."""

    async def list_active_ids(self) -> list[int]: ...

    async def list_changed_since(self, since: datetime | None) -> list[tuple[int, datetime]]:
        """(id, updated_at) of products changed after `since`; every product, hidden ones
        included, when `since` is None."""


def get_product_index_source(session_factory: async_sessionmaker) -> ProductIndexSource:
    """What the indexer reads (workers, CLI): the real catalog. The fixture-backed
    `fake_services.default_catalog()` stays for tests and the offline eval."""
    from app.modules.catalog.service import SqlCatalogService  # imports this module

    return SqlCatalogService(session_factory)


# --- Catalog and orders (owned by TV2; spec 8.1) -------------------------------------------


class ProductSummary(BaseModel):
    id: int
    slug: str
    name: str
    brand: str
    category: str
    min_price: int
    in_stock: bool
    image_url: str | None = None


class VariantView(BaseModel):
    id: int
    sku: str
    attributes: dict[str, str]
    price: int
    compare_at_price: int | None = None
    stock: int


class ProductDetail(ProductSummary):
    description: str
    specs: dict[str, Any]
    avg_rating: float | None = None
    variants: list[VariantView]


class OrderItemView(BaseModel):
    product_name: str
    variant_label: str
    quantity: int


class OrderEvent(BaseModel):
    to_status: str
    created_at: datetime


class OrderView(BaseModel):
    code: str
    status: str
    created_at: datetime
    total: int
    items: list[OrderItemView]
    history: list[OrderEvent]


class CatalogService(Protocol):
    async def search(
        self,
        *,
        query: str | None,
        category: str | None,
        brand: str | None,
        min_price: int | None,
        max_price: int | None,
        size: str | None,
        limit: int,
    ) -> list[ProductSummary]:
        """Active products only. `in_stock` and `min_price` consider only variants of `size`
        when it is given."""

    async def get_detail(self, product_id: int) -> ProductDetail | None:
        """None when missing or inactive."""


class OrderService(Protocol):
    async def get_for_user(self, code: str, user_id: str) -> OrderView | None:
        """None when the order does not exist or belongs to someone else (same answer)."""


def get_catalog_service(session_factory: async_sessionmaker, cache: Any = None) -> CatalogService:
    """The chat tools' catalog: TV2's real service. `cache` is the Redis client, if any."""
    from app.modules.catalog.service import SqlCatalogService  # imports this module

    return SqlCatalogService(session_factory, cache)


def get_order_service(session_factory: async_sessionmaker) -> OrderService:
    """The chat tool's order lookup: TV1's real orders (#66)."""
    from app.modules.orders.chatbot_adapter import SqlOrderService  # imports this module

    return SqlOrderService(session_factory)
