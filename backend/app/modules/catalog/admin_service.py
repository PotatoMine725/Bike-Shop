from collections.abc import Sequence

from sqlalchemy import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError

from .admin_repository import AdminCatalogRepository, AdminProductFilters
from .admin_schemas import (
    AdminCategoryOut,
    AdminImageOut,
    AdminProductOut,
    AdminProductPage,
    AdminProductSummaryOut,
    AdminVariantOut,
)

PRODUCT_NOT_FOUND = ApiError(404, "product_not_found", "Không tìm thấy sản phẩm.")

# Categories have no type column: a category has the type of its root.
ROOT_TYPES = {"xe-dap": "bike", "linh-kien": "part", "phu-kien": "accessory"}


def category_types(rows: Sequence[Row]) -> dict[int, str | None]:
    """Product type of each category; None under an unknown root or in a cycle."""
    by_id = {row.id: row for row in rows}

    def type_of(row: Row) -> str | None:
        seen = set()
        while row.parent_id is not None:
            if row.id in seen:
                return None
            seen.add(row.id)
            row = by_id[row.parent_id]
        return ROOT_TYPES.get(row.slug)

    return {row.id: type_of(row) for row in rows}


def variant_out(row: Row) -> AdminVariantOut:
    attributes = {k: str(v) for k, v in row.attributes.items()}
    return AdminVariantOut.model_validate({**row._mapping, "attributes": attributes})


class AdminProductService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = AdminCatalogRepository(session)

    async def list_products(
        self, filters: AdminProductFilters, page: int, page_size: int
    ) -> AdminProductPage:
        rows, total = await self.repo.list_products(filters, (page - 1) * page_size, page_size)
        return AdminProductPage(
            items=[AdminProductSummaryOut(**row._mapping) for row in rows],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get(self, product_id: int) -> AdminProductOut:
        row = await self.repo.get_product(product_id)
        if row is None:
            raise PRODUCT_NOT_FOUND
        return AdminProductOut(
            **row._mapping,
            variants=[variant_out(v) for v in await self.repo.list_variants(product_id)],
            images=[
                AdminImageOut.model_validate(dict(i._mapping))
                for i in await self.repo.list_images(product_id)
            ],
        )

    async def categories(self) -> list[AdminCategoryOut]:
        rows = await self.repo.list_categories()
        types = category_types(rows)
        return [AdminCategoryOut(**row._mapping, type=types[row.id]) for row in rows]
