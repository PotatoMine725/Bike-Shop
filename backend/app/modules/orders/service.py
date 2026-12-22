from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.repository import OrderRepository


class OrderService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = OrderRepository(session)

    async def change_status(
        self,
        order_id: int,
        from_statuses: Sequence[str],
        to_status: str,
        changed_by: str | None,
    ) -> bool:
        """The only way an order changes status. Changes it only if it is currently in
        `from_statuses`, records the change in `order_status_history` and returns True;
        otherwise changes nothing and returns False.

        Side effects of a change (returning stock...) must run only when this returns True:
        webhook, job and customer may race, and the order row lock lets exactly one of them
        win. Runs in the caller's transaction; the caller commits.
        """
        current = await self.repo.lock_status(order_id)
        if current is None or current not in from_statuses:
            return False
        await self.repo.set_status(order_id, to_status)
        await self.repo.add_history(order_id, current, to_status, changed_by)
        return True

    async def cancel_order(self, order_id: int, changed_by: str | None) -> bool:
        """Cancels an order waiting for payment: returns its stock (once) and cancels the
        payment. False if the order was not `pending_payment`. The caller commits."""
        if not await self.change_status(order_id, ["pending_payment"], "cancelled", changed_by):
            return False
        await self.repo.add_stock(await self.repo.item_quantities(order_id))
        await self.repo.set_payment_status(order_id, "cancelled")
        return True
