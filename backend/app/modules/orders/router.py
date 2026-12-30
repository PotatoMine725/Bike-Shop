from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.catalog.schemas import ErrorBody
from app.modules.chatbot.errors import ApiError, api_error_handler
from app.modules.orders import notify
from app.modules.orders.models import ORDER_STATUSES
from app.modules.orders.schemas import CheckoutIn, OrderListOut, OrderOut, QuoteIn, QuoteOut
from app.modules.orders.service import OrderService
from app.modules.payments.deps import get_payment_provider
from app.modules.payments.provider import PaymentProvider

_UNAUTHORIZED = {401: {"description": "Missing, invalid, expired or revoked token"}}
router = APIRouter(prefix="/orders", tags=["orders"], responses=_UNAUTHORIZED)


def error_responses(**codes: str) -> dict:
    """OpenAPI error responses, e.g. `error_responses(e409="cart_empty")`."""
    return {
        int(status[1:]): {"model": ErrorBody, "description": f"`code`: {names}"}
        for status, names in codes.items()
    }


_CART_ERRORS = "cart_empty, product_unavailable, insufficient_stock, order_total_too_low"

_COUPON_ERRORS = {
    "e400": "coupon_not_started, coupon_expired, coupon_min_order_not_met",
    "e404": "coupon_not_found",
}

CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_session)]
Provider = Annotated[PaymentProvider, Depends(get_payment_provider)]
AppSettings = Annotated[Settings, Depends(get_settings)]


async def error_with_paid_mail(
    request: Request, error: ApiError, order_id: int, background_tasks: BackgroundTasks
) -> Response:
    """The error answer for a cancel that found the order paid, still queueing its `order_paid`
    mail: tasks added to BackgroundTasks are dropped when a handler raises, so the response is
    built here and carries them."""
    background_tasks.add_task(notify.enqueue_order_email, order_id, "order_paid")
    response = await api_error_handler(request, error)
    response.background = background_tasks
    return response


@router.post(
    "/checkout",
    status_code=201,
    responses=error_responses(
        **_COUPON_ERRORS,
        e409=f"{_CART_ERRORS}, coupon_exhausted, pending_order_exists, order_cancelled",
        e422="validation_error",
        e502="payment_provider_error",
        e503="payment_not_configured",
    ),
)
async def checkout(
    body: CheckoutIn,
    user: CurrentUser,
    session: Session,
    provider: Provider,
    settings: AppSettings,
) -> OrderOut:
    return await OrderService(session).checkout(user.id, body, provider, settings.frontend_url)


@router.post(
    "/quote",
    responses=error_responses(
        **_COUPON_ERRORS, e409=f"{_CART_ERRORS}, coupon_exhausted", e422="validation_error"
    ),
)
async def quote(user: CurrentUser, session: Session, body: QuoteIn | None = None) -> QuoteOut:
    return await OrderService(session).quote(user.id, body.coupon_code if body else None)


OrderStatus = Literal[ORDER_STATUSES]


@router.get("", responses=error_responses(e422="validation_error"))
async def list_my_orders(
    user: CurrentUser,
    session: Session,
    status: OrderStatus | None = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> OrderListOut:
    return await OrderService(session).list_own(user.id, status, page, page_size)


@router.get("/{code}", responses=error_responses(e404="order_not_found"))
async def get_my_order(code: str, user: CurrentUser, session: Session) -> OrderOut:
    return await OrderService(session).get_own(user.id, code)


@router.post(
    "/{code}/cancel",
    responses=error_responses(
        e404="order_not_found",
        e409="order_not_cancellable, order_already_paid",
        e502="payment_provider_error",
        e503="payment_not_configured",
    ),
)
async def cancel_my_order(
    code: str,
    user: CurrentUser,
    session: Session,
    provider: Provider,
    request: Request,
    background_tasks: BackgroundTasks,
) -> OrderOut:
    """Cancels an order that is still `pending_payment` and returns its stock. The Stripe
    session is closed first, so a cancelled order cannot be paid."""
    paid: list[int] = []
    try:
        return await OrderService(session).cancel_own(user.id, code, provider, paid.append)
    except ApiError as e:
        if not paid:
            raise
        # The customer had paid: the order is now `paid` and the answer is a 409.
        return await error_with_paid_mail(request, e, paid[0], background_tasks)
