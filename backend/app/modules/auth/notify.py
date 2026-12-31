"""Account mails. This side only queues a job, after the account is saved.

The task is called by name, so this module does not depend on the mail code: until the task
exists, the worker logs and drops the job.
"""

import logging

from app.modules.auth.service import VERIFICATION_TOKEN_TTL
from app.modules.orders.notify import BROKER_OPTIONS
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

TASK_NAME = "notifications.send_verification_email"
PASSWORD_RESET_TASK_NAME = "notifications.send_password_reset_email"
PASSWORD_RESET_TTL_SECONDS = 30 * 60


def enqueue_verification_email(user_id: str, email: str, token: str) -> None:
    """Queues the mail with the link `{FRONTEND_URL}/verify-email?token=<token>`. A broker error
    is logged, never raised: the account exists already. Neither the address nor the token is
    logged here.

    Blocking for a few seconds at most: in a request run it with `background_tasks.add_task`.
    """
    try:
        with celery_app.connection_for_write(transport_options=BROKER_OPTIONS) as connection:
            celery_app.send_task(
                TASK_NAME,
                kwargs={"user_id": user_id, "email": email, "token": token},
                connection=connection,
                retry=False,
                ignore_result=True,
                # A worker that was down for a day drops the job: the link in it is dead by then.
                expires=VERIFICATION_TOKEN_TTL.total_seconds(),
            )
    except Exception:
        logger.exception("could not queue the verification mail for user %s", user_id)


def enqueue_password_reset_email(user_id: str, email: str, token: str) -> None:
    """Queues the mail with the link `{FRONTEND_URL}/reset-password?token=<token>`."""
    try:
        with celery_app.connection_for_write(transport_options=BROKER_OPTIONS) as connection:
            celery_app.send_task(
                PASSWORD_RESET_TASK_NAME,
                kwargs={"user_id": user_id, "email": email, "token": token},
                connection=connection,
                retry=False,
                ignore_result=True,
                expires=PASSWORD_RESET_TTL_SECONDS,
            )
    except Exception:
        logger.exception("could not queue the password reset mail for user %s", user_id)
