from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.catalog.schemas import ErrorBody
from app.modules.orders.models import ORDER_STATUSES
from app.modules.orders.schemas import CheckoutIn, OrderListOut, OrderOut, QuoteIn, QuoteOut
from app.modules.orders.service import OrderService
from app.modules.payments.deps import get_payment_provider
from app.modules.payments.provider import PaymentProvider

_UNAUTHORIZED = {401: {"description": "Missing, invalid, expired or revoked token"}}
router = APIRouter(prefix="/orders", tags=["orders"], responses=_UNAUTHORIZED)


def _errors(**codes: str) -> dict:
    """OpenAPI error responses, e.g. `_errors(e409="cart_empty")`."""
    return {
        int(status[1:]): {"model": ErrorBody, "description": f"`code`: {names}"}
        for status, names in codes.items()
    }


_CART_ERRORS = "cart_empty, product_unavailable, insufficient_stock, order_total_too_low"

CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_session)]
Provider = Annotated[PaymentProvider, Depends(get_payment_provider)]
AppSettings = Annotated[Settings, Depends(get_settings)]


@router.post(
    "/checkout",
    status_code=201,
    responses=_errors(
        e409=f"{_CART_ERRORS}, pending_order_exists",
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


@router.post("/quote", responses=_errors(e409=_CART_ERRORS, e422="validation_error"))
async def quote(user: CurrentUser, session: Session, body: QuoteIn | None = None) -> QuoteOut:
    return await OrderService(session).quote(user.id)


OrderStatus = Literal[ORDER_STATUSES]


@router.get("", responses=_errors(e422="validation_error"))
async def list_my_orders(
    user: CurrentUser,
    session: Session,
    status: OrderStatus | None = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> OrderListOut:
    return await OrderService(session).list_own(user.id, status, page, page_size)


@router.get("/{code}", responses=_errors(e404="order_not_found"))
async def get_my_order(code: str, user: CurrentUser, session: Session) -> OrderOut:
    return await OrderService(session).get_own(user.id, code)


@router.post(
    "/{code}/cancel",
    responses=_errors(
        e404="order_not_found",
        e409="order_not_cancellable, order_already_paid",
        e502="payment_provider_error",
        e503="payment_not_configured",
    ),
)
async def cancel_my_order(
    code: str, user: CurrentUser, session: Session, provider: Provider
) -> OrderOut:
    """Cancels an order that is still `pending_payment` and returns its stock. The Stripe
    session is closed first, so a cancelled order cannot be paid."""
    return await OrderService(session).cancel_own(user.id, code, provider)
