"""Order mails. TV4's worker sends them; this side only queues a job, after the order commits.

The task is called by name, so this module does not depend on TV4's code: until the task
exists, the worker logs and drops the job and the order is not affected.
"""

import logging
from typing import Literal, get_args

from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

TASK_NAME = "notifications.send_order_email"
OrderEmailKind = Literal["order_paid", "order_status_changed", "order_refunded"]


def enqueue_order_email(order_id: int, kind: OrderEmailKind) -> None:
    """Queues the mail. Call it only after commit. A broker error is logged, never raised: the
    order change is already saved and must not fail because a mail could not be queued."""
    if kind not in get_args(OrderEmailKind):
        raise ValueError(f"unknown order email kind: {kind}")
    try:
        celery_app.send_task(TASK_NAME, kwargs={"order_id": order_id, "kind": kind}, retry=False)
    except Exception:
        logger.exception("could not queue %s mail for order %s", kind, order_id)
