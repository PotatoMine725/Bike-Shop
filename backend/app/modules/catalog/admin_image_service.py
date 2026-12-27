"""Saves the image list of a product."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError

from .admin_repository import AdminCatalogRepository
from .admin_schemas import AdminImageInput, AdminImageOut, AdminImagesOut
from .admin_service import PRODUCT_NOT_FOUND, saving
from .cloudinary import CloudinaryConfig, is_shop_image_url

IMAGE_NOT_IN_PRODUCT = ApiError(
    422, "image_not_in_product", "Có ảnh không thuộc sản phẩm này. Hãy tải lại trang."
)
VARIANT_NOT_IN_PRODUCT = ApiError(
    422, "variant_not_in_product", "Có biến thể không thuộc sản phẩm này. Hãy tải lại trang."
)
INVALID_IMAGE_URL = ApiError(422, "invalid_image_url", "Ảnh phải được tải lên qua trang quản trị.")


class AdminImageService:
    def __init__(self, session: AsyncSession, config: CloudinaryConfig | None) -> None:
        self.session = session
        self.config = config
        self.repo = AdminCatalogRepository(session)

    async def replace(self, product_id: int, images: list[AdminImageInput]) -> AdminImagesOut:
        async with saving(self.session):
            # Product, then variants: the lock order of every admin write. Saving a
            # `variant_id` locks that variant too (foreign key), so take all in id order.
            if await self.repo.lock_product(product_id) is None:
                raise PRODUCT_NOT_FOUND
            variants = set(await self.repo.lock_variants(product_id))
            current = {row.id for row in await self.repo.list_images(product_id)}
            if any(i.id is not None and i.id not in current for i in images):
                raise IMAGE_NOT_IN_PRODUCT
            if any(i.variant_id is not None and i.variant_id not in variants for i in images):
                raise VARIANT_NOT_IN_PRODUCT
            if not all(self._is_ours(i.url) for i in images if i.url is not None):
                raise INVALID_IMAGE_URL
            await self.repo.replace_images(product_id, images)
            saved = await self.repo.list_images(product_id)
        return AdminImagesOut(
            images=[AdminImageOut.model_validate(dict(row._mapping)) for row in saved]
        )

    def _is_ours(self, url: str) -> bool:
        """Without a configured account, no new url is known to be the shop's."""
        return self.config is not None and is_shop_image_url(self.config, url)
