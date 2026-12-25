"""The chatbot's order lookup (#66): its `OrderService` protocol on the real orders."""

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.modules.chatbot.services import OrderEvent, OrderItemView, OrderView
from app.modules.orders.repository import OrderRepository


class SqlOrderService:
    """Takes a session factory because the chat pipeline keeps one instance for the app's
    lifetime."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self.session_factory = session_factory

    async def get_for_user(self, code: str, user_id: str) -> OrderView | None:
        """None when the order does not exist or belongs to someone else (same answer)."""
        async with self.session_factory() as session:
            repo = OrderRepository(session)
            order_id = await repo.find_own_order(user_id, code.strip())
            if order_id is None:
                return None
            order = await repo.get_order(order_id)
            return OrderView(
                code=order.code,
                status=order.status,
                created_at=order.created_at,
                total=order.total,
                items=[
                    OrderItemView(
                        product_name=i.product_name,
                        variant_label=i.variant_label,
                        quantity=i.quantity,
                    )
                    for i in await repo.list_items(order_id)
                ],
                history=[
                    OrderEvent(to_status=h.to_status, created_at=h.created_at)
                    for h in await repo.list_history(order_id)
                ],
            )
