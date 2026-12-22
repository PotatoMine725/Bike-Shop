from sqlalchemy import Row, case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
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

    async def lock_cart(self, user_id: str) -> int:
        """Creates the user's cart if needed and locks its row until the transaction ends.

        Every write starts here, so two writes of the same user run one after the other and the
        second one reads what the first one committed. Lock order for any transaction that
        also locks variants (checkout): the cart first, then variants by ascending id.
        """
        stmt = insert(Cart).values(user_id=user_id)
        stmt = stmt.on_conflict_do_update(
            index_elements=[Cart.user_id], set_={"updated_at": func.now()}
        ).returning(Cart.id)
        return await self.session.scalar(stmt)

    async def get_variant(self, variant_id: int) -> Row | None:
        """(id, stock, is_active) of the variant, or None if it does not exist."""
        stmt = (
            select(ProductVariant.id, ProductVariant.stock, Product.is_active)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(ProductVariant.id == variant_id)
        )
        return (await self.session.execute(stmt)).one_or_none()

    async def get_quantity(self, cart_id: int, variant_id: int) -> int:
        quantity = await self.session.scalar(
            select(CartItem.quantity).where(
                CartItem.cart_id == cart_id, CartItem.variant_id == variant_id
            )
        )
        return quantity or 0

    async def upsert_item(self, cart_id: int, variant_id: int, quantity: int) -> None:
        stmt = insert(CartItem).values(cart_id=cart_id, variant_id=variant_id, quantity=quantity)
        await self.session.execute(
            stmt.on_conflict_do_update(
                constraint="uq_cart_items_cart_id_variant_id",
                set_={"quantity": stmt.excluded.quantity},
            )
        )

    async def get_item(self, cart_id: int, item_id: int) -> Row | None:
        """(id, quantity, stock, is_active) of a line of this cart; None for a line that does
        not exist or belongs to another cart."""
        stmt = (
            select(CartItem.id, CartItem.quantity, ProductVariant.stock, Product.is_active)
            .join(ProductVariant, ProductVariant.id == CartItem.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(CartItem.id == item_id, CartItem.cart_id == cart_id)
        )
        return (await self.session.execute(stmt)).one_or_none()

    async def set_quantity(self, item_id: int, quantity: int) -> None:
        await self.session.execute(
            update(CartItem).where(CartItem.id == item_id).values(quantity=quantity)
        )

    async def delete_item(self, item_id: int) -> None:
        await self.session.execute(delete(CartItem).where(CartItem.id == item_id))
