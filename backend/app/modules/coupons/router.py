from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.catalog.schemas import ErrorBody
from app.modules.coupons.schemas import CouponQuoteOut, CouponValidateIn
from app.modules.coupons.service import CouponService

_UNAUTHORIZED = {401: {"description": "Missing, invalid, expired or revoked token"}}
router = APIRouter(prefix="/coupons", tags=["coupons"], responses=_UNAUTHORIZED)

_VALIDATE_ERRORS = {
    status: {"model": ErrorBody, "description": f"`code`: {codes}"}
    for status, codes in {
        400: "coupon_not_started, coupon_expired, coupon_min_order_not_met",
        404: "coupon_not_found",
        409: "coupon_exhausted",
        422: "validation_error",
    }.items()
}

CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_session)]


@router.post("/validate", responses=_VALIDATE_ERRORS)
async def validate(body: CouponValidateIn, user: CurrentUser, session: Session) -> CouponQuoteOut:
    """Previews a code. The use is only held when the order is placed."""
    return await CouponService(session).validate(body)
