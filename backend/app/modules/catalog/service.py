from datetime import datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.chatbot.chunker import ProductIndexView
from app.modules.chatbot.errors import ApiError
from app.modules.chatbot.services import ProductDetail, ProductSummary, VariantView

from . import repository as repo
from .cache import BRANDS_KEY, CATEGORIES_KEY, cached_json
from .schemas import (
    BrandOut,
    CategoryNode,
    ProductDetailOut,
    ProductImageOut,
    ProductListItem,
    ProductPage,
    ProductSort,
)


def _detail_out(d: repo.DetailRows) -> ProductDetailOut:
    p = d.product
    in_stock = any(v.stock > 0 for v in d.variants)
    return ProductDetailOut(
        id=p.id,
        slug=p.slug,
        name=p.name,
        brand=d.brand,
        brand_slug=d.brand_slug,
        category=d.category,
        category_slug=d.category_slug,
        description=p.description,
        specs=p.specs,
        min_price=min((v.price for v in d.variants), default=p.min_price),
        in_stock=in_stock,
        avg_rating=float(p.avg_rating) if p.avg_rating is not None else None,
        image_url=d.images[0].url if d.images else None,
        images=[ProductImageOut(url=i.url, variant_id=i.variant_id) for i in d.images],
        variants=[
            VariantView(
                id=v.id,
                sku=v.sku,
                attributes={k: str(val) for k, val in v.attributes.items()},
                price=v.price,
                compare_at_price=v.compare_at_price,
                stock=v.stock,
            )
            for v in d.variants
        ],
    )


class SqlCatalogService:
    def __init__(self, session_factory: async_sessionmaker, cache=None) -> None:
        self._sf = session_factory
        self._cache = cache

    async def list_products(self, f: repo.ProductFilters) -> ProductPage:
        async with self._sf() as session:
            variants = repo.variant_summary(f)
            rows = await repo.list_products(session, f, variants)
            total = await repo.count_products(session, f, variants)
        return ProductPage(
            items=[ProductListItem.model_validate(r, from_attributes=True) for r in rows],
            page=f.page,
            page_size=f.page_size,
            total=total,
        )

    async def get_by_slug(self, slug: str) -> ProductDetailOut:
        found = None
        if "\x00" not in slug:  # PostgreSQL text cannot hold it, so no product has it
            async with self._sf() as session:
                found = await repo.get_detail(session, slug=slug)
        if found is None:
            raise ApiError(404, "product_not_found", "Không tìm thấy sản phẩm.")
        return _detail_out(found)

    async def categories(self) -> list[CategoryNode]:
        async def load() -> list[dict]:
            async with self._sf() as session:
                rows = await repo.list_categories(session)
            nodes = {c.id: CategoryNode(id=c.id, name=c.name, slug=c.slug) for c in rows}
            roots: list[CategoryNode] = []
            for c in rows:
                parent = nodes.get(c.parent_id) if c.parent_id is not None else None
                (parent.children if parent else roots).append(nodes[c.id])
            return [n.model_dump() for n in roots]

        data = await cached_json(self._cache, CATEGORIES_KEY, load)
        return [CategoryNode.model_validate(n) for n in data]

    async def brands(self) -> list[BrandOut]:
        async def load() -> list[dict]:
            async with self._sf() as session:
                rows = await repo.list_brands(session)
            return [BrandOut.model_validate(b, from_attributes=True).model_dump() for b in rows]

        data = await cached_json(self._cache, BRANDS_KEY, load)
        return [BrandOut.model_validate(b) for b in data]

    # --- chatbot `CatalogService` Protocol ----------------------------------------------------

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
        """Active products only; `size` is the frame size (see `ProductFilters.frame_size`)."""
        f = repo.ProductFilters(
            q=(query or "").strip() or None,
            category=category,
            brand=brand,
            min_price=min_price,
            max_price=max_price,
            frame_size=size,
            # CHAT-064: a few slots only, so with a budget keep the products closest to it
            sort=ProductSort.newest if max_price is None else ProductSort.price_desc,
            page=1,
            page_size=max(1, min(limit, 100)),
        )
        return (await self.list_products(f)).items

    async def get_detail(self, product_id: int) -> ProductDetail | None:
        async with self._sf() as session:
            found = await repo.get_detail(session, product_id=product_id)
        return _detail_out(found) if found else None

    # --- chatbot `ProductIndexSource` Protocol -------------------------------------------------

    async def get_for_index(self, product_id: int) -> ProductIndexView | None:
        """None when the product does not exist or is hidden."""
        async with self._sf() as session:
            row = await repo.get_index_row(session, product_id)
        if row is None:
            return None
        return ProductIndexView(
            id=row.id,
            name=row.name,
            type=row.type,
            category_name=row.category_name,
            category_slug=row.category_slug,
            brand_name=row.brand_name,
            brand_slug=row.brand_slug,
            specs=row.specs,
            description=row.description,
        )

    async def list_active_ids(self) -> list[int]:
        async with self._sf() as session:
            return await repo.list_active_product_ids(session)

    async def list_changed_since(self, since: datetime | None) -> list[tuple[int, datetime]]:
        """(id, updated_at) of products changed after `since`; hidden ones included, since a
        hidden product must have its document removed."""
        async with self._sf() as session:
            return await repo.list_product_changes(session, since)
