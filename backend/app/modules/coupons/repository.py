from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.coupons.models import Coupon


class CouponRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def add(self, coupon: Coupon) -> None:
        self.session.add(coupon)

    async def get_by_code(self, code: str) -> Coupon | None:
        """Reads fresh values even if this session loaded the coupon before."""
        return await self.session.scalar(
            select(Coupon).where(Coupon.code == code).execution_options(populate_existing=True)
        )

    async def take_use(self, coupon_id: int) -> bool:
        """Takes one use if one is left. One statement: a concurrent caller waits for the row
        lock, then PostgreSQL checks the condition again on the new count."""
        taken = await self.session.scalar(
            update(Coupon)
            .where(
                Coupon.id == coupon_id,
                or_(Coupon.max_uses.is_(None), Coupon.used_count < Coupon.max_uses),
            )
            .values(used_count=Coupon.used_count + 1)
            .returning(Coupon.id)
        )
        return taken is not None

    async def return_use(self, coupon_id: int) -> None:
        await self.session.execute(
            update(Coupon)
            .where(Coupon.id == coupon_id, Coupon.used_count > 0)
            .values(used_count=Coupon.used_count - 1)
        )
