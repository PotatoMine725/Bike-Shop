from sqlalchemy import Row, case, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.models import Cart, CartItem
from app.modules.catalog.models import Product, ProductImage, ProductVariant


class CartRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_lines(self, user_id: str) -> list[Row]:
        """Every line of the user's cart with live variant/product data, in one query."""
        image_url = (
            select(ProductImage.url)
            .where(ProductImage.product_id == Product.id)
            .order_by(
                case((ProductImage.variant_id == ProductVariant.id, 0), else_=1),
                ProductImage.sort_order,
                ProductImage.id,
            )
            .limit(1)
            .correlate(Product, ProductVariant)
            .scalar_subquery()
        )
        stmt = (
            select(
                CartItem.id,
                CartItem.variant_id,
                CartItem.quantity,
                ProductVariant.sku,
                ProductVariant.attributes,
                ProductVariant.price,
                ProductVariant.compare_at_price,
                ProductVariant.stock,
                Product.id.label("product_id"),
                Product.slug.label("product_slug"),
                Product.name.label("product_name"),
                Product.is_active,
                image_url.label("image_url"),
            )
            .join(Cart, Cart.id == CartItem.cart_id)
            .join(ProductVariant, ProductVariant.id == CartItem.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Cart.user_id == user_id)
            .order_by(CartItem.id)
        )
        return list((await self.session.execute(stmt)).all())
