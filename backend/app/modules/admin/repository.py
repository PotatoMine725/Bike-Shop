from collections.abc import Collection
from datetime import date

from sqlalchemy import Date, Row, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Product, ProductVariant
from app.modules.orders.models import Order, OrderItem


def _placed_between(date_from: date, date_to: date):
    """Days in Vietnam time, both included; the same day the admin order list filters on."""
    day = cast(func.timezone("Asia/Ho_Chi_Minh", Order.created_at), Date)
    return day.between(date_from, date_to)


class StatsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def totals_by_status(self, date_from: date, date_to: date) -> list[Row]:
        """(status, orders, total) per status; a status without orders has no row."""
        rows = await self.session.execute(
            select(
                Order.status,
                func.count().label("orders"),
                func.sum(Order.total).label("total"),
            )
            .where(_placed_between(date_from, date_to))
            .group_by(Order.status)
        )
        return list(rows.all())

    async def top_products(
        self, date_from: date, date_to: date, statuses: Collection[str], limit: int
    ) -> list[Row]:
        """(product_id, product_name, quantity_sold), most sold first. Hidden products count; a
        line whose variant is gone has no product left and drops out."""
        sold = func.sum(OrderItem.quantity)
        rows = await self.session.execute(
            select(
                Product.id.label("product_id"),
                Product.name.label("product_name"),
                sold.label("quantity_sold"),
            )
            .select_from(OrderItem)
            .join(Order, Order.id == OrderItem.order_id)
            .join(ProductVariant, ProductVariant.id == OrderItem.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Order.status.in_(statuses), _placed_between(date_from, date_to))
            .group_by(Product.id)
            .order_by(sold.desc(), Product.id)
            .limit(limit)
        )
        return list(rows.all())

    async def low_stock(self, max_stock: int) -> list[Row]:
        """(sku, product_name, attributes, stock) of every variant of a product on sale with at
        most `max_stock` left, the emptiest first."""
        rows = await self.session.execute(
            select(
                ProductVariant.sku,
                Product.name.label("product_name"),
                ProductVariant.attributes,
                ProductVariant.stock,
            )
            .join(Product, Product.id == ProductVariant.product_id)
            .where(Product.is_active, ProductVariant.stock <= max_stock)
            .order_by(ProductVariant.stock, ProductVariant.sku)
        )
        return list(rows.all())
