"""`/api/admin/coupons`: coupon management (#56). Every endpoint needs the admin role."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.catalog.schemas import error_responses
from app.modules.chatbot.deps import Principal, require_admin
from app.modules.coupons.admin_service import AdminCouponService
from app.modules.coupons.schemas import CouponCreate, CouponOut

Admin = Annotated[Principal, Depends(require_admin)]  # switch to auth's require_role in #137
Session = Annotated[AsyncSession, Depends(get_session)]

router = APIRouter(
    prefix="/admin/coupons",
    tags=["coupons-admin"],
    # `require_admin` reads the header itself; this only shows the token in the API docs.
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)


@router.post(
    "",
    status_code=201,
    responses=error_responses(e409="coupon_code_taken", e422="validation_error"),
)
async def create_coupon(body: CouponCreate, _: Admin, session: Session) -> CouponOut:
    """The code is stored in upper case. Times need a UTC offset."""
    return await AdminCouponService(session).create(body)
