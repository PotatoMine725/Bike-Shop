from datetime import date

from sqlalchemy import Date, Row, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.models import Order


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
