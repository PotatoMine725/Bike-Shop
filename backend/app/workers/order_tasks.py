"""Celery tasks for orders."""

import asyncio
import logging

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings
from app.modules.chatbot.errors import ApiError
from app.modules.orders import notify
from app.modules.orders.service import OrderService
from app.modules.payments.deps import get_payment_provider
from app.modules.payments.provider import PaymentProvider, PaymentProviderError
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


def _queue_paid_mail(order_id: int) -> None:
    # Blocking is fine here: the task's event loop has nothing else to run.
    notify.enqueue_order_email(order_id, "order_paid")


async def expire_overdue(
    session_factory: async_sessionmaker[AsyncSession], provider: PaymentProvider | None
) -> int:
    """Cancels the orders past their payment deadline, or marks them paid if the payment did
    happen (lost webhook). Returns how many were settled. An order that fails is logged and
    left for the next run; it does not stop the others."""
    async with session_factory() as session:
        order_ids = await OrderService(session).list_overdue()
    settled = 0
    for order_id in order_ids:
        try:
            async with session_factory() as session:
                await OrderService(session).close_and_cancel(
                    order_id, provider, changed_by=None, on_paid=_queue_paid_mail
                )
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
    return settled


def _provider(settings: Settings) -> PaymentProvider | None:
    """None without a test key: then only orders that never got a session can be cancelled."""
    try:
        return get_payment_provider(settings)
    except ApiError:
        return None


async def _expire_overdue() -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        return await expire_overdue(
            async_sessionmaker(engine, expire_on_commit=False), _provider(settings)
        )
    finally:
        await engine.dispose()


@celery_app.task(name="orders.expire_overdue")
def expire_overdue_task() -> int:
    return asyncio.run(_expire_overdue())
