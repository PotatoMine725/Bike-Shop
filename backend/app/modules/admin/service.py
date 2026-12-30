from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.admin.repository import StatsRepository
from app.modules.admin.schemas import StatsOut, TopProductOut
from app.modules.orders.models import ORDER_STATUSES

# Paid and not refunded: what counts as revenue.
REVENUE_STATUSES = ("paid", "processing", "shipping", "delivered")
TOP_PRODUCT_LIMIT = 5


class StatsService:
    def __init__(self, session: AsyncSession) -> None:
        self.repo = StatsRepository(session)

    async def get(self, date_from: date, date_to: date) -> StatsOut:
        totals = await self.repo.totals_by_status(date_from, date_to)
        top = await self.repo.top_products(date_from, date_to, REVENUE_STATUSES, TOP_PRODUCT_LIMIT)
        counts = dict.fromkeys(ORDER_STATUSES, 0)
        counts.update({row.status: row.orders for row in totals})
        return StatsOut(
            # sum() of a BIGINT comes back as Decimal.
            revenue=int(sum(row.total for row in totals if row.status in REVENUE_STATUSES)),
            total_orders=sum(counts.values()),
            orders_by_status=counts,
            top_products=[TopProductOut.model_validate(row, from_attributes=True) for row in top],
        )
