"""`/api/admin/orders`: the shop's order management (#66). Every endpoint needs the admin role."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.chatbot.deps import Principal, require_admin
from app.modules.chatbot.errors import ApiError
from app.modules.orders.admin_service import AdminOrderService
from app.modules.orders.repository import AdminOrderFilters
from app.modules.orders.router import OrderStatus, error_responses
from app.modules.orders.schemas import AdminOrderListOut, AdminOrderOut

# require_admin reads the header itself; bearer_scheme only tells OpenAPI a token is needed.
router = APIRouter(
    prefix="/admin/orders",
    tags=["admin orders"],
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)

Admin = Annotated[Principal, Depends(require_admin)]  # switch to auth's require_role in #137
Session = Annotated[AsyncSession, Depends(get_session)]
# Bigger ids do not fit the column and would fail in the driver instead of being refused.
OrderId = Annotated[int, Path(ge=1, le=2**63 - 1)]


@router.get("", responses=error_responses(e422="validation_error"))
async def list_orders(
    admin: Admin,
    session: Session,
    q: Annotated[str | None, Query(max_length=200)] = None,
    status: OrderStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AdminOrderListOut:
    """`q` matches part of the code, contact email or recipient, ignoring case and accents."""
    if date_from is not None and date_to is not None and date_from > date_to:
        raise ApiError(422, "validation_error", "date_from phải trước hoặc trùng date_to.")
    filters = AdminOrderFilters((q or "").strip() or None, status, date_from, date_to)
    return await AdminOrderService(session).list(filters, page, page_size)


@router.get(
    "/{order_id}", responses=error_responses(e404="order_not_found", e422="validation_error")
)
async def get_order(order_id: OrderId, admin: Admin, session: Session) -> AdminOrderOut:
    return await AdminOrderService(session).get(order_id)
