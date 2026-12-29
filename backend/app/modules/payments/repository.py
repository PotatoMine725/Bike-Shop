from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.payments.models import Payment, StripeEvent


class PaymentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record_event(self, event_id: str, event_type: str) -> bool:
        """Records a webhook event; False if it was already recorded (processed).

        A second delivery of an event still being processed waits on the primary key until
        the first transaction ends, then sees the row (False), or inserts it if the first one
        rolled back.
        """
        stmt = (
            insert(StripeEvent)
            .values(event_id=event_id, type=event_type)
            .on_conflict_do_nothing(index_elements=[StripeEvent.event_id])
            .returning(StripeEvent.event_id)
        )
        return await self.session.scalar(stmt) is not None

    async def find_order_by_intent(self, payment_intent_id: str) -> int | None:
        return await self.session.scalar(
            select(Payment.order_id).where(Payment.stripe_payment_intent_id == payment_intent_id)
        )

    async def find_order_by_session(self, session_id: str) -> int | None:
        return await self.session.scalar(
            select(Payment.order_id).where(Payment.stripe_session_id == session_id)
        )
