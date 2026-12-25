from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from typing import Any

from sqlalchemy import Row
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError

from .admin_repository import AdminCatalogRepository, AdminProductFilters
from .admin_schemas import (
    AdminCategoryOut,
    AdminImageOut,
    AdminProductCreate,
    AdminProductOut,
    AdminProductPage,
    AdminProductPatch,
    AdminProductSummaryOut,
    AdminVariantOut,
)

PRODUCT_NOT_FOUND = ApiError(404, "product_not_found", "Không tìm thấy sản phẩm.")
PRODUCT_HAS_NO_VARIANTS = ApiError(
    409,
    "product_has_no_variants",
    "Sản phẩm chưa có biến thể nên chưa bán được. Hãy thêm biến thể trước.",
)
CATEGORY_NOT_FOUND = ApiError(422, "category_not_found", "Danh mục không tồn tại.")
BRAND_NOT_FOUND = ApiError(422, "brand_not_found", "Thương hiệu không tồn tại.")
CATEGORY_TYPE_MISMATCH = ApiError(
    422, "category_type_mismatch", "Loại sản phẩm không khớp với danh mục đã chọn."
)

CONSTRAINT_ERRORS = {
    "products_slug_key": ApiError(
        409, "product_slug_taken", "Slug này đã được dùng cho sản phẩm khác."
    ),
    "products_category_id_fkey": CATEGORY_NOT_FOUND,  # deleted since it was checked
    "products_brand_id_fkey": BRAND_NOT_FOUND,
    "product_variants_sku_key": ApiError(
        409, "variant_sku_taken", "SKU này đã được dùng cho biến thể khác."
    ),
}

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


@asynccontextmanager
async def saving(session: AsyncSession) -> AsyncIterator[None]:
    """Commits the block. A broken constraint becomes its API error, so that two requests racing
    for one slug give a 409, not a 500."""
    try:
        yield
        await session.commit()
    except IntegrityError as e:
        await session.rollback()
        # Set by asyncpg. The message is not searched: it quotes the values the user sent.
        name = getattr(e.orig.__cause__, "constraint_name", None)
        if name in CONSTRAINT_ERRORS:
            raise CONSTRAINT_ERRORS[name] from e
        raise


def usage_text(carts: int, orders: int) -> str:
    """Where a variant is used, e.g. "3 giỏ hàng và 2 đơn hàng"."""
    counts = ((carts, "giỏ hàng"), (orders, "đơn hàng"))
    return " và ".join(f"{n} {name}" for n, name in counts if n)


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

    async def create(self, data: AdminProductCreate) -> AdminProductOut:
        values = data.model_dump()
        await self._check_references(values, values["type"], values["category_id"])
        if data.is_active:
            raise PRODUCT_HAS_NO_VARIANTS  # variants can only be added to an existing product
        async with saving(self.session):
            product_id = await self.repo.insert_product(values | {"min_price": 0})
            return await self.get(product_id)

    async def update(self, product_id: int, data: AdminProductPatch) -> AdminProductOut:
        values = data.model_dump(exclude_unset=True)
        if not values:
            return await self.get(product_id)
        async with saving(self.session):
            current = await self.repo.lock_product(product_id)
            if current is None:
                raise PRODUCT_NOT_FOUND
            await self._check_references(
                values,
                values.get("type", current.type),
                values.get("category_id", current.category_id),
            )
            if values.get("is_active") and not await self.repo.has_variants(product_id):
                raise PRODUCT_HAS_NO_VARIANTS
            await self.repo.update_product(product_id, values)
            return await self.get(product_id)

    async def delete(self, product_id: int) -> None:
        """Only a product that no cart or order holds: its cart lines would disappear and its
        orders could not return stock."""
        async with saving(self.session):
            if await self.repo.lock_product(product_id) is None:
                raise PRODUCT_NOT_FOUND
            carts, orders = await self.repo.usage(await self.repo.lock_variants(product_id))
            if carts or orders:
                raise ApiError(
                    409,
                    "product_in_use",
                    f"Sản phẩm đang có trong {usage_text(carts, orders)} nên không xoá được. "
                    "Hãy chuyển sang ngừng bán.",
                )
            await self.repo.delete_product(product_id)

    async def _check_references(
        self, values: dict[str, Any], product_type: str, category_id: int
    ) -> None:
        """Checks what `values` changes, so a product whose type already differs from its
        category can still be renamed."""
        if values.keys() & {"type", "category_id"}:
            types = category_types(await self.repo.list_categories())
            if category_id not in types:
                raise CATEGORY_NOT_FOUND
            if types[category_id] not in (None, product_type):
                raise CATEGORY_TYPE_MISMATCH
        if "brand_id" in values and not await self.repo.brand_exists(values["brand_id"]):
            raise BRAND_NOT_FOUND
