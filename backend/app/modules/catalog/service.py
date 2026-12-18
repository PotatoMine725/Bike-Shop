from sqlalchemy.ext.asyncio import async_sessionmaker

from . import repository as repo
from .schemas import ProductListItem, ProductPage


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
