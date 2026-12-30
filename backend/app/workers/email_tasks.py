"""Celery task that sends the order mails queued by `app.modules.orders.notify`.

A mail is claimed in Redis before it is sent, so a job that arrives twice, or two jobs that lead
to the same mail, send it once. A failed mail never changes the order.
"""

import asyncio
import logging

import redis
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings
from app.modules.notifications.email_service import EmailError, get_email_service
from app.modules.notifications.order_mail import OrderMail, build_order_mail
from app.modules.orders import notify
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

CLAIM_S = 600  # how long a claim lasts if the worker dies while sending
SENT_S = 7 * 24 * 3600


def retry_delay(retries: int) -> int:
    return 30 * 4**retries


async def _build(settings: Settings, order_id: int, kind: str) -> OrderMail | None:
    # The session is closed before the mail is sent: no connection is held during SMTP.
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with async_sessionmaker(engine)() as session:
            return await build_order_mail(session, order_id, kind, settings.frontend_url)
    finally:
        await engine.dispose()


def _release(store: redis.Redis, key: str, order_id: int) -> None:
    """Never raises: the error that made us give up the claim is the one to report."""
    try:
        store.delete(key)
    except redis.RedisError as e:
        logger.warning("order %s: could not release the mail claim: %s", order_id, type(e).__name__)


def send_order_email(order_id: int, kind: str) -> str:
    """Returns sent, skipped, duplicate or not_configured."""
    settings = get_settings()
    service = get_email_service(settings)
    if service is None:
        logger.warning("order %s: %s mail not sent: Mailtrap is not configured", order_id, kind)
        return "not_configured"
    mail = asyncio.run(_build(settings, order_id, kind))
    if mail is None:
        logger.warning("order %s: no %s mail to send", order_id, kind)
        return "skipped"

    with redis.Redis.from_url(
        settings.redis_url, socket_timeout=5, socket_connect_timeout=5
    ) as store:
        if not store.set(mail.key, "sending", nx=True, ex=CLAIM_S):
            logger.info("order %s: %s mail already sent or being sent", order_id, kind)
            return "duplicate"
        try:
            service.send(mail.email)
        except BaseException:
            _release(store, mail.key, order_id)
            raise
        try:
            store.set(mail.key, "sent", ex=SENT_S)
        except redis.RedisError as e:
            # No retry: the mail is gone.
            logger.warning(
                "order %s: %s mail sent but not recorded: %s", order_id, kind, type(e).__name__
            )
    return "sent"


@celery_app.task(name=notify.TASK_NAME, bind=True, max_retries=3)
def send_order_email_task(self, order_id: int, kind: str) -> str:
    try:
        return send_order_email(order_id, kind)
    except EmailError as e:
        error = e
    except (SQLAlchemyError, OSError, redis.RedisError) as e:
        # The name only: the message can quote a statement and its values.
        error = EmailError(type(e).__name__, retryable=True)

    last = self.request.retries >= self.max_retries
    log = logger.error if last or not error.retryable else logger.warning
    log(
        "order %s: %s mail not sent: %s (SMTP code %s, attempt %s)",
        order_id,
        kind,
        error.kind,
        error.code,
        self.request.retries + 1,
    )
    if not error.retryable:
        return "failed"
    raise self.retry(exc=error, countdown=retry_delay(self.request.retries))
