"""Celery tasks for orders."""

import asyncio
import logging
import time

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.modules.orders import notify
from app.modules.orders.service import OrderService
from app.modules.payments.deps import get_optional_payment_provider
from app.modules.payments.provider import PaymentProvider, PaymentProviderError
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

BATCH = 50  # orders handled without an error per run
# Failing orders do not use up the batch, so a run is also bounded in time: if Stripe is down, each
# order may wait for its timeouts. Shorter than the 300 s between runs.
RUN_BUDGET_S = 240
_now = time.monotonic  # replaced in tests


def _queue_paid_mail(order_id: int) -> None:
    # Blocking is fine here: the task's event loop has nothing else to run.
    notify.enqueue_order_email(order_id, "order_paid")


async def expire_overdue(
    session_factory: async_sessionmaker[AsyncSession], provider: PaymentProvider | None
) -> int:
    """Cancels the orders past their payment deadline, or marks them paid if the payment did
    happen (lost webhook). Returns how many were settled, not counting the ones moved to
    `review`. An order that fails is logged and left for the next run; it does not stop the
    others, older or newer. Stops after `BATCH` orders or `RUN_BUDGET_S` seconds."""
    deadline = _now() + RUN_BUDGET_S
    settled = handled = 0
    after = None
    while True:
        async with session_factory() as session:
            page = await OrderService(session).list_overdue(BATCH, after)
        if not page:
            return settled
        after = page[-1]
        for _, order_id in page:
            if handled >= BATCH or _now() >= deadline:
                return settled
            try:
                async with session_factory() as session:
                    service = OrderService(session)
                    await service.close_and_cancel(
                        order_id, provider, changed_by=None, on_paid=_queue_paid_mail
                    )
                    handled += 1
                    if not await service.in_review(order_id):
                        settled += 1
            except PaymentProviderError as e:
                # Only safe fields: no traceback, the provider's message may echo request data.
                logger.warning(
                    "order %s: could not expire it: %s (Stripe request %s)",
                    order_id,
                    e.kind,
                    e.request_id,
                )
            except Exception:
                logger.exception("order %s: could not expire it", order_id)


# Without a test key only orders that never got a session can be cancelled.
_provider = get_optional_payment_provider


async def _expire_overdue() -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        return await expire_overdue(
            async_sessionmaker(engine, expire_on_commit=False),
            _provider(settings),
        )
    finally:
        await engine.dispose()


@celery_app.task(name="orders.expire_overdue")
def expire_overdue_task() -> int:
    return asyncio.run(_expire_overdue())
