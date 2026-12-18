from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.chatbot.errors import ApiError
from app.modules.chatbot.services import VariantView

from . import repository as repo
from .schemas import ProductDetailOut, ProductImageOut, ProductListItem, ProductPage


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
        async with self._sf() as session:
            found = await repo.get_detail(session, slug=slug)
        if found is None:
            raise ApiError(404, "product_not_found", "Không tìm thấy sản phẩm.")
        return _detail_out(found)
