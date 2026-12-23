"""Stripe webhook events. The webhook is the source of truth for payment: the success page
never marks an order paid."""

import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.service import OrderService
from app.modules.payments.provider import PaidSession
from app.modules.payments.repository import PaymentRepository

logger = logging.getLogger(__name__)


class StripeWebhookService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = PaymentRepository(session)

    async def handle(self, event_id: str, event_type: str, obj: dict[str, Any]) -> int | None:
        """Applies one verified event in the caller's transaction (the caller commits once,
        so the event row and the order change are saved together or not at all).

        Returns the id of an order this event has just marked paid, so the caller can queue
        its mail after commit; None otherwise.
        """
        if not await self.repo.record_event(event_id, event_type):
            logger.info("stripe event %s already processed", event_id)
            return None
        if event_type == "checkout.session.completed":
            order_id = await self._order_of(obj)
            if order_id is not None and await OrderService(self.session).mark_paid(
                order_id, _paid_session(obj)
            ):
                return order_id
        elif event_type == "checkout.session.expired":
            order_id = await self._order_of(obj)
            if order_id is not None:
                # Returns the stock once; does nothing unless still pending_payment.
                await OrderService(self.session).cancel_order(order_id, changed_by=None)
        # Other types are recorded and ignored.
        return None

    async def _order_of(self, session_obj: dict[str, Any]) -> int | None:
        """The order whose payment has this Checkout Session. Never found from
        metadata.order_id alone: machines sharing the Stripe test account reuse order ids."""
        order_id = await self.repo.find_order_by_session(session_obj["id"])
        if order_id is None:
            logger.warning("stripe session %s matches no payment; ignored", session_obj["id"])
        return order_id


def _paid_session(obj: dict[str, Any]) -> PaidSession:
    intent = obj.get("payment_intent")
    return PaidSession(
        session_id=obj["id"],
        payment_status=obj.get("payment_status"),
        amount_total=obj.get("amount_total"),
        currency=obj.get("currency"),
        order_id=(obj.get("metadata") or {}).get("order_id"),
        payment_intent_id=intent.get("id") if isinstance(intent, dict) else intent,
    )
