from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.models import User
from app.modules.auth.router import get_current_user
from app.modules.cart.schemas import MAX_ID, AddItemIn, CartOut, MergeIn, MergeOut, UpdateItemIn
from app.modules.cart.service import CartService

router = APIRouter(prefix="/cart", tags=["cart"])

CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_session)]
ItemId = Annotated[int, Path(ge=1, le=MAX_ID)]


@router.get("")
async def get_cart(user: CurrentUser, session: Session) -> CartOut:
    return await CartService(session).get_cart(user.id)


@router.post("/items")
async def add_item(body: AddItemIn, user: CurrentUser, session: Session) -> CartOut:
    return await CartService(session).add_item(user.id, body.variant_id, body.quantity)


@router.patch("/items/{item_id}")
async def update_item(
    item_id: ItemId, body: UpdateItemIn, user: CurrentUser, session: Session
) -> CartOut:
    return await CartService(session).update_item(user.id, item_id, body.quantity)


@router.delete("/items/{item_id}")
async def remove_item(item_id: ItemId, user: CurrentUser, session: Session) -> CartOut:
    return await CartService(session).remove_item(user.id, item_id)


@router.post("/merge")
async def merge(body: MergeIn, user: CurrentUser, session: Session) -> MergeOut:
    return await CartService(session).merge(user.id, body.items)
