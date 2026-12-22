from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.repository import CartRepository
from app.modules.cart.schemas import CartOut


class CartService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = CartRepository(session)

    async def get_cart(self, user_id: str) -> CartOut:
        return CartOut()
