"""Celery tasks that send the order mails queued by `app.modules.orders.notify` and the
verification mails queued by `app.modules.auth.notify`.

A verification job holds the address and the token, so the arguments of a task are never logged.

A mail is claimed in Redis before it is sent, so a job that arrives twice, or two jobs that lead
to the same mail, send it once. A failed mail never changes the order or the account.
"""

import asyncio
import logging

import redis
from celery import Task
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings
from app.modules.notifications.email_service import EmailError, get_email_service
from app.modules.notifications.mail import Mail
from app.modules.notifications.order_mail import build_order_mail
from app.modules.notifications.password_reset_mail import build_password_reset_mail
from app.modules.notifications.verification_mail import build_verification_mail
from app.modules.orders import notify
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

VERIFICATION_TASK_NAME = "notifications.send_verification_email"
PASSWORD_RESET_TASK_NAME = "notifications.send_password_reset_email"
CLAIM_S = 600  # how long a claim lasts if the worker dies while sending
SENT_S = 7 * 24 * 3600


def retry_delay(retries: int) -> int:
    return 30 * 4**retries


async def _build(settings: Settings, write, *args) -> Mail | None:
    """Calls `write(session, *args, frontend_url)`."""
    # The session is closed before the mail is sent: no connection is held during SMTP.
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with async_sessionmaker(engine)() as session:
            return await write(session, *args, settings.frontend_url)
    finally:
        await engine.dispose()


def _release(store: redis.Redis, key: str, what: str) -> None:
    """Never raises: the error that made us give up the claim is the one to report."""
    try:
        store.delete(key)
    except redis.RedisError as e:
        logger.warning("%s: could not release the claim: %s", what, type(e).__name__)


def _send(what: str, write, *args) -> str:
    """Returns sent, skipped, duplicate or not_configured. `what` names the mail in the logs, so
    it never holds an address or a token."""
    settings = get_settings()
    service = get_email_service(settings)
    if service is None:
        logger.warning("%s not sent: Mailtrap is not configured", what)
        return "not_configured"
    mail = asyncio.run(_build(settings, write, *args))
    if mail is None:
        logger.warning("%s skipped: nothing to send", what)
        return "skipped"

    with redis.Redis.from_url(
        settings.redis_url, socket_timeout=5, socket_connect_timeout=5
    ) as store:
        if not store.set(mail.key, "sending", nx=True, ex=CLAIM_S):
            logger.info("%s already sent or being sent", what)
            return "duplicate"
        try:
            service.send(mail.email)
        except BaseException:
            _release(store, mail.key, what)
            raise
        try:
            store.set(mail.key, "sent", ex=SENT_S)
        except redis.RedisError as e:
            # No retry: the mail is gone.
            logger.warning("%s sent but not recorded: %s", what, type(e).__name__)
    return "sent"


def _send_or_retry(task: Task, what: str, write, *args) -> str:
    try:
        return _send(what, write, *args)
    except EmailError as e:
        error = e
    except (SQLAlchemyError, OSError, redis.RedisError) as e:
        # The name only: the message can quote a statement and its values.
        error = EmailError(type(e).__name__, retryable=True)

    last = task.request.retries >= task.max_retries
    log = logger.error if last or not error.retryable else logger.warning
    log(
        "%s not sent: %s (SMTP code %s, attempt %s)",
        what,
        error.kind,
        error.code,
        task.request.retries + 1,
    )
    if not error.retryable:
        return "failed"
    # Outside the `except` blocks on purpose: inside one, Celery prints the original error with
    # the retry, and a database error quotes the values of its statement.
    raise task.retry(exc=error, countdown=retry_delay(task.request.retries))


@celery_app.task(name=notify.TASK_NAME, bind=True, max_retries=3)
def send_order_email_task(self, order_id: int, kind: str) -> str:
    return _send_or_retry(self, f"order {order_id}: {kind} mail", build_order_mail, order_id, kind)


# Queued by name from `app.modules.auth.notify`. No result is stored for it.
@celery_app.task(name=VERIFICATION_TASK_NAME, bind=True, max_retries=3, ignore_result=True)
def send_verification_email_task(self, user_id: str, email: str, token: str) -> str:
    return _send_or_retry(
        self, f"user {user_id}: verification mail", build_verification_mail, user_id, email, token
    )


@celery_app.task(name=PASSWORD_RESET_TASK_NAME, bind=True, max_retries=3, ignore_result=True)
def send_password_reset_email_task(self, user_id: str, email: str, token: str) -> str:
    return _send_or_retry(
        self,
        f"user {user_id}: password reset mail",
        build_password_reset_mail,
        user_id,
        email,
        token,
    )
