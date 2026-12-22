from sqlalchemy import func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import ProductVariant
from app.modules.orders.models import Order, OrderItem, OrderStatusHistory
from app.modules.payments.models import Payment


class OrderRepository:
    """Lock order for any transaction that takes several locks: carts, then orders, then
    product_variants by ascending id (then coupons)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def lock_status(self, order_id: int) -> str | None:
        """Locks the order row until the transaction ends; returns its status."""
        return await self.session.scalar(
            select(Order.status).where(Order.id == order_id).with_for_update()
        )

    async def set_status(self, order_id: int, status: str) -> None:
        await self.session.execute(
            update(Order).where(Order.id == order_id).values(status=status, updated_at=func.now())
        )

    async def add_history(
        self, order_id: int, from_status: str | None, to_status: str, changed_by: str | None
    ) -> None:
        await self.session.execute(
            insert(OrderStatusHistory).values(
                order_id=order_id,
                from_status=from_status,
                to_status=to_status,
                changed_by=changed_by,
            )
        )

    async def item_quantities(self, order_id: int) -> dict[int, int]:
        """Quantity per variant of the order; lines of deleted variants are left out."""
        rows = await self.session.execute(
            select(OrderItem.variant_id, func.sum(OrderItem.quantity))
            .where(OrderItem.order_id == order_id, OrderItem.variant_id.is_not(None))
            .group_by(OrderItem.variant_id)
        )
        return {variant_id: int(quantity) for variant_id, quantity in rows.all()}

    async def add_stock(self, quantities: dict[int, int]) -> None:
        """Adds `quantities` (negative to take) to each variant, locking them by ascending id."""
        ids = sorted(quantities)
        if not ids:
            return
        await self.session.execute(
            select(ProductVariant.id)
            .where(ProductVariant.id.in_(ids))
            .order_by(ProductVariant.id)
            .with_for_update()
        )
        for variant_id in ids:
            await self.session.execute(
                update(ProductVariant)
                .where(ProductVariant.id == variant_id)
                .values(stock=ProductVariant.stock + quantities[variant_id])
            )

    async def set_payment_status(self, order_id: int, status: str) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(status=status, updated_at=func.now())
        )
