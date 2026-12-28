"""`/api/admin/coupons`: coupon management (#56). Every endpoint needs the admin role."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.catalog.schemas import error_responses
from app.modules.chatbot.deps import Principal, require_admin
from app.modules.coupons.admin_service import AdminCouponService
from app.modules.coupons.schemas import CouponCreate, CouponOut, CouponPage, CouponPatch

Admin = Annotated[Principal, Depends(require_admin)]  # switch to auth's require_role in #137
Session = Annotated[AsyncSession, Depends(get_session)]
# Bigger ids do not fit the column and would fail in the driver instead of being refused.
CouponId = Annotated[int, Path(ge=1, le=2**63 - 1)]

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


@router.get("", responses=error_responses(e422="validation_error"))
async def list_coupons(
    _: Admin,
    session: Session,
    q: Annotated[str | None, Query(max_length=200)] = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> CouponPage:
    """Newest first. `q` matches part of the code, ignoring case."""
    return await AdminCouponService(session).list(q, page, page_size)


@router.get(
    "/{coupon_id}",
    responses=error_responses(e404="coupon_not_found", e422="validation_error"),
)
async def get_coupon(coupon_id: CouponId, _: Admin, session: Session) -> CouponOut:
    return await AdminCouponService(session).get(coupon_id)


@router.patch(
    "/{coupon_id}",
    responses=error_responses(
        e404="coupon_not_found", e409="coupon_max_uses_below_used", e422="validation_error"
    ),
)
async def update_coupon(
    coupon_id: CouponId, body: CouponPatch, _: Admin, session: Session
) -> CouponOut:
    """Changes only the fields sent; `is_active: false` switches the code off. Orders already
    placed keep their discount."""
    return await AdminCouponService(session).update(coupon_id, body)


@router.delete(
    "/{coupon_id}",
    status_code=204,
    responses=error_responses(
        e404="coupon_not_found", e409="coupon_in_use", e422="validation_error"
    ),
)
async def delete_coupon(coupon_id: CouponId, _: Admin, session: Session) -> None:
    """Deletes a coupon that no order ever used; switch it off (`is_active`) otherwise."""
    await AdminCouponService(session).delete(coupon_id)
