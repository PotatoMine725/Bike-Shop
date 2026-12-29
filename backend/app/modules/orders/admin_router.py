"""`/api/admin/orders`: the shop's order management (#66). Every endpoint needs the admin role."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Path, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.chatbot.deps import Principal, require_admin
from app.modules.chatbot.errors import ApiError
from app.modules.orders import notify
from app.modules.orders.admin_service import AdminOrderService
from app.modules.orders.refund_service import RefundService
from app.modules.orders.repository import AdminOrderFilters
from app.modules.orders.router import OrderStatus, error_responses, error_with_paid_mail
from app.modules.orders.schemas import AdminOrderListOut, AdminOrderOut, AdminStatusIn
from app.modules.payments.deps import get_optional_payment_provider, get_payment_provider
from app.modules.payments.provider import PaymentProvider

# require_admin reads the header itself; bearer_scheme only tells OpenAPI a token is needed.
router = APIRouter(
    prefix="/admin/orders",
    tags=["admin orders"],
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)

Admin = Annotated[Principal, Depends(require_admin)]  # switch to auth's require_role in #137
Session = Annotated[AsyncSession, Depends(get_session)]
Provider = Annotated[PaymentProvider | None, Depends(get_optional_payment_provider)]
RequiredProvider = Annotated[PaymentProvider, Depends(get_payment_provider)]
# PostgreSQL text cannot hold a NUL byte: the query would fail instead of matching nothing.
NO_NUL = r"^[^\x00]*$"
# Bigger ids do not fit the column and would fail in the driver instead of being refused.
OrderId = Annotated[int, Path(ge=1, le=2**63 - 1)]


@router.get("", responses=error_responses(e422="validation_error"))
async def list_orders(
    admin: Admin,
    session: Session,
    q: Annotated[str | None, Query(max_length=200, pattern=NO_NUL)] = None,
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


@router.patch(
    "/{order_id}/status",
    responses=error_responses(
        e404="order_not_found",
        e409="invalid_status_transition",
        e422="validation_error",
        e502="payment_provider_error",
        e503="payment_not_configured",
    ),
)
async def change_order_status(
    order_id: OrderId,
    body: AdminStatusIn,
    admin: Admin,
    session: Session,
    provider: Provider,
    request: Request,
    background_tasks: BackgroundTasks,
) -> AdminOrderOut:
    """`paid` → `processing` → `shipping` → `delivered` (the customer is mailed about the last
    two), or `cancelled` for an order still waiting for payment."""
    service = AdminOrderService(session)
    if body.status == "cancelled":
        paid: list[int] = []
        try:
            return await service.cancel(order_id, provider, admin.user_id, paid.append)
        except ApiError as e:
            if not paid:
                raise
            return await error_with_paid_mail(request, e, paid[0], background_tasks)
    order = await service.move(order_id, body.status, admin.user_id)
    if body.status in ("shipping", "delivered"):
        background_tasks.add_task(notify.enqueue_order_email, order_id, "order_status_changed")
    return order


@router.post(
    "/{order_id}/refund",
    responses=error_responses(
        e404="order_not_found",
        e409="order_not_refundable",
        e422="validation_error",
        e502="payment_provider_error",
        e503="payment_not_configured",
    ),
)
async def refund_order(
    order_id: OrderId,
    admin: Admin,
    session: Session,
    provider: RequiredProvider,
    background_tasks: BackgroundTasks,
) -> AdminOrderOut:
    """Refunds everything paid for a `paid` or `processing` order and returns its stock. The
    order stays `refunding` until Stripe says the refund succeeded."""

    def queue_mail(refunded_order_id: int) -> None:
        background_tasks.add_task(notify.enqueue_order_email, refunded_order_id, "order_refunded")

    return await RefundService(session).refund_order(order_id, admin.user_id, provider, queue_mail)
