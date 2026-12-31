from celery import Celery

from app.core.config import get_settings

celery_app = Celery(
    "bike_shop",
    broker=get_settings().redis_url,
    backend=get_settings().redis_url,
    include=[
        "app.workers.chatbot_tasks",
        "app.workers.email_tasks",
        "app.workers.order_tasks",
    ],
)
celery_app.autodiscover_tasks(["app.workers"])

celery_app.conf.beat_schedule = {
    # CHAT-056: repair lost reindex jobs; at most ~15 minutes of staleness.
    "chatbot-reconcile-kb": {"task": "chatbot.reconcile_kb", "schedule": 900.0},
    # Safety net for a missed `checkout.session.expired` or `completed` webhook.
    "orders-expire-overdue": {"task": "orders.expire_overdue", "schedule": 300.0},
}
