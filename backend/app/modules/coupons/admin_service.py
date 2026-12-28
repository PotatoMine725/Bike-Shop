from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError
from app.modules.coupons.models import Coupon
from app.modules.coupons.repository import CouponRepository
from app.modules.coupons.schemas import CouponCreate, CouponOut

CONSTRAINT_ERRORS = {
    "uq_coupons_code": ApiError(409, "coupon_code_taken", "Mã giảm giá này đã tồn tại."),
}


@asynccontextmanager
async def _saving(session: AsyncSession) -> AsyncIterator[None]:
    """Commits the block. A broken constraint becomes its API error, so that two requests racing
    for one code give a 409, not a 500."""
    try:
        yield
        await session.commit()
    except IntegrityError as e:
        await session.rollback()
        # Set by asyncpg. The message is not searched: it quotes the values the user sent.
        name = getattr(e.orig.__cause__, "constraint_name", None)
        if name in CONSTRAINT_ERRORS:
            raise CONSTRAINT_ERRORS[name] from e
        raise


def _invalid(message: str) -> ApiError:
    return ApiError(422, "validation_error", message)


def _check_terms(
    coupon_type: str, value: int, starts_at: datetime | None, expires_at: datetime | None
) -> None:
    """The rules that involve two fields, so no single field validator can check them."""
    if coupon_type == "percent" and value > 100:
        raise _invalid("value: Mã phần trăm phải từ 1 đến 100.")
    if starts_at is not None and expires_at is not None and expires_at <= starts_at:
        raise _invalid("expires_at: Thời điểm hết hạn phải sau thời điểm bắt đầu.")


class AdminCouponService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = CouponRepository(session)

    async def create(self, data: CouponCreate) -> CouponOut:
        _check_terms(data.type, data.value, data.starts_at, data.expires_at)
        coupon = Coupon(**data.model_dump())
        async with _saving(self.session):
            self.repo.add(coupon)
        await self.session.refresh(coupon)  # server defaults, times as stored
        return CouponOut.model_validate(coupon)
