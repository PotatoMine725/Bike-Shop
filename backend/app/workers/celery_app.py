from celery import Celery

from app.core.config import get_settings

celery_app = Celery(
    "bike_shop",
    broker=get_settings().redis_url,
    backend=get_settings().redis_url,
    include=["app.workers.chatbot_tasks"],
)
celery_app.autodiscover_tasks(["app.workers"])

celery_app.conf.beat_schedule = {
    # CHAT-056: repair lost reindex jobs; at most ~15 minutes of staleness.
    "chatbot-reconcile-kb": {"task": "chatbot.reconcile_kb", "schedule": 900.0},
}
