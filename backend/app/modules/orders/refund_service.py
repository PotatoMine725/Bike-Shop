"""Full refunds through Stripe (#67). `refunding` covers the time Stripe has not answered yet;
status changes go through `OrderService`, which also locks the order row."""

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.chatbot.errors import ApiError
from app.modules.orders.admin_service import AdminOrderService
from app.modules.orders.repository import OrderRepository
from app.modules.orders.schemas import AdminOrderOut
from app.modules.orders.service import ORDER_NOT_FOUND, OrderService
from app.modules.payments.provider import PaymentProvider, Refund

ORDER_NOT_REFUNDABLE = ApiError(
    409, "order_not_refundable", "Chỉ hoàn tiền được đơn đã thanh toán và chưa giao."
)
REFUNDABLE = ("paid", "processing")
# Stripe has the refund but has not moved the money yet; the webhook will say how it ends.
UNDECIDED = ("pending", "requires_action", None)


@dataclass(frozen=True)
class Attempt:
    """One try at refunding an order; `key` is its Stripe idempotency key."""

    order_id: int
    order_code: str
    payment_intent_id: str
    key: str

    def metadata(self) -> dict[str, str]:
        return {
            "order_id": str(self.order_id),
            "order_code": self.order_code,
            "refund_key": self.key,
        }


class RefundService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = OrderRepository(session)

    async def refund_order(
        self,
        order_id: int,
        admin_id: str,
        provider: PaymentProvider,
        on_refunded: Callable[[int], None],
    ) -> AdminOrderOut:
        """Refunds everything the customer paid. No transaction is open while Stripe is called.

        `on_refunded(order_id)` is called once, after commit, if this call made the order
        `refunded`: the caller queues the mail there.
        """
        attempt = await self.start(order_id, admin_id)
        await provider.list_refunds(attempt.payment_intent_id)
        refund = await provider.create_refund(
            attempt.payment_intent_id, attempt.metadata(), attempt.key
        )
        await self._apply(attempt, refund, admin_id, on_refunded)
        return await AdminOrderService(self.session).get(order_id)

    async def start(self, order_id: int, admin_id: str) -> Attempt:
        """Moves the order to `refunding` with a new idempotency key. Commits."""
        status = await self.repo.lock_status(order_id)
        if status is None:
            raise ORDER_NOT_FOUND
        state = await self.repo.get_refund_state(order_id)
        if status not in REFUNDABLE or state.stripe_payment_intent_id is None:
            raise ORDER_NOT_REFUNDABLE
        await OrderService(self.session).change_status(order_id, REFUNDABLE, "refunding", admin_id)
        key = uuid.uuid4()
        await self.repo.start_refund(order_id, key)
        await self.session.commit()
        return Attempt(order_id, state.code, state.stripe_payment_intent_id, str(key))

    async def finish(self, order_id: int, refund_id: str, changed_by: str | None) -> bool:
        """The money went back: returns the stock (once) and marks the payment `refunded`.
        False if the order was not `refunding`. The caller commits."""
        orders = OrderService(self.session)
        if not await orders.change_status(order_id, ["refunding"], "refunded", changed_by):
            return False
        await self.repo.add_stock(await self.repo.item_quantities(order_id))
        await self.repo.set_payment_refunded(order_id, refund_id)
        return True

    async def _apply(
        self,
        attempt: Attempt,
        refund: Refund,
        admin_id: str,
        on_refunded: Callable[[int], None],
    ) -> None:
        """Records what Stripe answered. Commits."""
        refunded = False
        if refund.status == "succeeded":
            refunded = await self.finish(attempt.order_id, refund.id, admin_id)
        elif refund.status in UNDECIDED:
            # Under the row lock: a webhook may have settled the order meanwhile.
            if await self.repo.lock_status(attempt.order_id) == "refunding":
                await self.repo.set_refund_id(attempt.order_id, refund.id)
        await self.session.commit()
        if refunded:
            on_refunded(attempt.order_id)
