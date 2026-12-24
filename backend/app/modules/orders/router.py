from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.catalog.schemas import ErrorBody
from app.modules.orders.schemas import CheckoutIn, OrderOut, QuoteIn, QuoteOut
from app.modules.orders.service import OrderService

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


@router.post(
    "/checkout",
    status_code=201,
    responses=_errors(e409=f"{_CART_ERRORS}, pending_order_exists", e422="validation_error"),
)
async def checkout(body: CheckoutIn, user: CurrentUser, session: Session) -> OrderOut:
    return await OrderService(session).checkout(user.id, body)


@router.post("/quote", responses=_errors(e409=_CART_ERRORS, e422="validation_error"))
async def quote(user: CurrentUser, session: Session, body: QuoteIn | None = None) -> QuoteOut:
    return await OrderService(session).quote(user.id)
