import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError
from app.modules.coupons.models import Coupon
from app.modules.coupons.repository import CouponRepository
from app.modules.coupons.schemas import (
    CouponCreate,
    CouponOut,
    CouponPage,
    CouponPatch,
)

IN_USE = ApiError(409, "coupon_in_use", "Mã đã có đơn sử dụng, không xoá được. Hãy tắt mã.")
MAX_USES_BELOW_USED = ApiError(
    409,
    "coupon_max_uses_below_used",
    "Số lượt tối đa không được nhỏ hơn số lượt đã dùng.",
)
CONSTRAINT_ERRORS = {
    "uq_coupons_code": ApiError(409, "coupon_code_taken", "Mã giảm giá này đã tồn tại."),
    # A cancelled order gave its use back but still points at the coupon.
    "fk_orders_coupon_id_coupons": IN_USE,
}


NOT_FOUND = ApiError(404, "coupon_not_found", "Không tìm thấy mã giảm giá.")
_CODE_PART = re.compile(r"[A-Z0-9_-]+")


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

    async def update(self, coupon_id: int, data: CouponPatch) -> CouponOut:
        coupon = await self.repo.get_for_update(coupon_id)
        if coupon is None:
            raise NOT_FOUND
        changes = data.model_dump(exclude_unset=True)
        merged = CouponOut.model_validate(coupon).model_copy(update=changes)
        _check_terms(merged.type, merged.value, merged.starts_at, merged.expires_at)
        if merged.max_uses is not None and merged.max_uses < merged.used_count:
            raise MAX_USES_BELOW_USED
        async with _saving(self.session):
            for field, value in changes.items():
                setattr(coupon, field, value)
        await self.session.refresh(coupon)
        return CouponOut.model_validate(coupon)

    async def delete(self, coupon_id: int) -> None:
        async with _saving(self.session):
            if not await self.repo.delete_unused(coupon_id):
                raise IN_USE if await self.repo.get(coupon_id) else NOT_FOUND

    async def list(self, q: str | None, page: int, page_size: int) -> CouponPage:
        part = (q or "").strip().upper() or None
        coupons, total = [], 0
        # A character that no code can have matches nothing (and NUL would fail in the DB).
        if part is None or _CODE_PART.fullmatch(part):
            coupons, total = await self.repo.list_newest(part, (page - 1) * page_size, page_size)
        return CouponPage(
            items=[CouponOut.model_validate(c) for c in coupons],
            page=page,
            page_size=page_size,
            total=total,
        )

    async def get(self, coupon_id: int) -> CouponOut:
        coupon = await self.repo.get(coupon_id)
        if coupon is None:
            raise NOT_FOUND
        return CouponOut.model_validate(coupon)
