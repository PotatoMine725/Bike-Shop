"""Order mails. TV4's worker sends them; this side only queues a job, after the order commits.

The task is called by name, so this module does not depend on TV4's code: until the task
exists, the worker logs and drops the job and the order is not affected.
"""

import logging
from typing import Literal, get_args

from redis.backoff import NoBackoff
from redis.retry import Retry

from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

TASK_NAME = "notifications.send_order_email"
OrderEmailKind = Literal["order_paid", "order_status_changed", "order_refunded"]

# Only for queueing mails (the worker and other tasks keep the app's settings). Without these,
# an unreachable broker holds the caller for many seconds: no connect timeout, and redis-py
# and kombu each retry.
BROKER_OPTIONS = {
    "socket_connect_timeout": 2,
    "socket_timeout": 2,
    "retry": Retry(NoBackoff(), 0),
    "max_retries": 0,
}


def enqueue_order_email(order_id: int, kind: OrderEmailKind) -> None:
    """Queues the mail. Call it only after commit. A broker error is logged, never raised: the
    order change is already saved and must not fail because a mail could not be queued.

    Blocking: a few seconds at most when the broker does not answer. In a request handler run
    it off the event loop, after the response: `background_tasks.add_task(...)`.
    """
    if kind not in get_args(OrderEmailKind):
        raise ValueError(f"unknown order email kind: {kind}")
    try:
        with celery_app.connection_for_write(transport_options=BROKER_OPTIONS) as connection:
            celery_app.send_task(
                TASK_NAME,
                kwargs={"order_id": order_id, "kind": kind},
                connection=connection,
                retry=False,
                # Nobody reads the result, and subscribing for it waits on the result
                # backend with no useful limit.
                ignore_result=True,
            )
    except Exception:
        logger.exception("could not queue %s mail for order %s", kind, order_id)
