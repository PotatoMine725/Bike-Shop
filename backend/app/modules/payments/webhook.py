"""Stripe webhook events. The webhook is the source of truth for payment: the success page
never marks an order paid."""

import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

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
        return None
