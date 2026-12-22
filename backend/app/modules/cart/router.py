from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.cart.schemas import CartOut
from app.modules.cart.service import CartService

router = APIRouter(prefix="/cart", tags=["cart"])

CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("")
async def get_cart(user: CurrentUser, session: Session) -> CartOut:
    return await CartService(session).get_cart(user.id)
