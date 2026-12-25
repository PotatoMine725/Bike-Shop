from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.coupons.models import Coupon


class CouponRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_code(self, code: str) -> Coupon | None:
        """Reads fresh values even if this session loaded the coupon before."""
        return await self.session.scalar(
            select(Coupon).where(Coupon.code == code).execution_options(populate_existing=True)
        )
