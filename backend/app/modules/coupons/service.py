from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.coupons.models import Coupon
from app.modules.coupons.pricing import check_coupon, exhausted, normalize_code, not_found
from app.modules.coupons.repository import CouponRepository
from app.modules.coupons.schemas import CouponQuoteOut, CouponValidateIn


@dataclass(frozen=True)
class AppliedCoupon:
    coupon_id: int
    code: str
    type: str
    value: int
    discount: int


async def _find(session: AsyncSession, code: str) -> Coupon:
    normalized = normalize_code(code)
    coupon = await CouponRepository(session).get_by_code(normalized) if normalized else None
    if coupon is None:
        raise not_found()
    return coupon


def _apply(coupon: Coupon, subtotal: int, now: datetime) -> AppliedCoupon:
    return AppliedCoupon(
        coupon_id=coupon.id,
        code=coupon.code,
        type=coupon.type,
        value=coupon.value,
        discount=check_coupon(coupon, subtotal=subtotal, now=now),
    )


async def quote_coupon(
    session: AsyncSession, *, code: str, subtotal: int, now: datetime
) -> AppliedCoupon:
    """What the code would take off `subtotal`. Holds no use and writes nothing."""
    return _apply(await _find(session, code), subtotal, now)


async def redeem_coupon(
    session: AsyncSession, *, code: str, subtotal: int, now: datetime
) -> AppliedCoupon:
    """Holds one use in the caller's transaction (no commit), so a rolled back order holds
    nothing. Lock order for checkout: cart, order, variants, then the coupon."""
    applied = await quote_coupon(session, code=code, subtotal=subtotal, now=now)
    if not await CouponRepository(session).take_use(applied.coupon_id):
        raise exhausted()
    return applied


async def release_coupon(session: AsyncSession, coupon_id: int) -> None:
    """Gives a held use back, without committing. It cannot tell whether that was already done:
    call it only in the transaction that moves an order from `pending_payment` to `cancelled`."""
    await CouponRepository(session).return_use(coupon_id)


class CouponService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def validate(self, data: CouponValidateIn) -> CouponQuoteOut:
        applied = await quote_coupon(
            self.session, code=data.code, subtotal=data.subtotal, now=datetime.now(UTC)
        )
        return CouponQuoteOut(
            code=applied.code,
            type=applied.type,
            value=applied.value,
            subtotal=data.subtotal,
            discount=applied.discount,
            subtotal_after_discount=data.subtotal - applied.discount,
        )
