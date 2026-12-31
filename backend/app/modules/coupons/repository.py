from collections.abc import Sequence

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.coupons.models import Coupon


class CouponRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def add(self, coupon: Coupon) -> None:
        self.session.add(coupon)

    async def get(self, coupon_id: int) -> Coupon | None:
        return await self.session.get(Coupon, coupon_id)

    async def get_for_update(self, coupon_id: int) -> Coupon | None:
        """Locks the row: orders cannot take a use until the caller commits."""
        return await self.session.get(
            Coupon, coupon_id, with_for_update=True, populate_existing=True
        )

    async def delete_unused(self, coupon_id: int) -> bool:
        """Deletes the coupon if no use is held. One statement, so an order that takes a use at
        the same time wins: PostgreSQL checks the count again after its row lock."""
        deleted = await self.session.scalar(
            delete(Coupon)
            .where(Coupon.id == coupon_id, Coupon.used_count == 0)
            .returning(Coupon.id)
        )
        return deleted is not None

    async def list_newest(
        self, code_part: str | None, offset: int, limit: int
    ) -> tuple[Sequence[Coupon], int]:
        where = []
        if code_part is not None:
            where.append(Coupon.code.contains(code_part, autoescape=True))  # `_` is literal
        total = await self.session.scalar(select(func.count()).select_from(Coupon).where(*where))
        coupons = await self.session.scalars(
            select(Coupon).where(*where).order_by(Coupon.id.desc()).offset(offset).limit(limit)
        )
        return coupons.all(), total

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
