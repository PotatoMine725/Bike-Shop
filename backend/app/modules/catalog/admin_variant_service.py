from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError

from .admin_repository import AdminCatalogRepository
from .admin_schemas import AdminVariantCreate, AdminVariantOut, AdminVariantPatch
from .admin_service import PRODUCT_NOT_FOUND, saving, variant_out

VARIANT_NOT_FOUND = ApiError(404, "variant_not_found", "Không tìm thấy biến thể.")


def _check_prices(price: int, compare_at_price: int | None) -> None:
    if compare_at_price is not None and compare_at_price < price:
        raise ApiError(422, "validation_error", "compare_at_price: must not be lower than price")


class AdminVariantService:
    """Every write locks the product, then its variants by ascending id. Carts and orders lock
    variants in the same order and never the product, so nothing deadlocks."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = AdminCatalogRepository(session)

    async def create(self, data: AdminVariantCreate) -> AdminVariantOut:
        _check_prices(data.price, data.compare_at_price)
        async with saving(self.session):
            if await self.repo.lock_product(data.product_id) is None:
                raise PRODUCT_NOT_FOUND
            variant_id = await self.repo.insert_variant(data.model_dump())
            await self.repo.sync_min_price(data.product_id)
            return await self._get(variant_id)

    async def update(self, variant_id: int, data: AdminVariantPatch) -> AdminVariantOut:
        values = data.model_dump(exclude_unset=True)
        if ("stock" in values) != ("expected_stock" in values):
            raise ApiError(
                422, "validation_error", "expected_stock: must be sent together with stock"
            )
        expected_stock = values.pop("expected_stock", None)
        variant = await self._get(variant_id)
        if not values:
            return variant
        async with saving(self.session):
            await self.repo.lock_product(variant.product_id)
            current = await self.repo.lock_variant(variant_id)
            if current is None:  # deleted since it was read
                raise VARIANT_NOT_FOUND
            if "stock" in values and current.stock != expected_stock:
                raise ApiError(
                    409,
                    "stock_changed",
                    f"Tồn kho vừa đổi thành {current.stock}. Hãy tải lại rồi sửa.",
                )
            if values.keys() & {"price", "compare_at_price"}:
                _check_prices(
                    values.get("price", current.price),
                    values.get("compare_at_price", current.compare_at_price),
                )
            await self.repo.update_variant(variant_id, values)
            if "price" in values:
                await self.repo.sync_min_price(variant.product_id)
            return await self._get(variant_id)

    async def _get(self, variant_id: int) -> AdminVariantOut:
        row = await self.repo.get_variant(variant_id)
        if row is None:
            raise VARIANT_NOT_FOUND
        return variant_out(row)
