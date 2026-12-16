from celery import Celery

from app.core.config import get_settings

celery_app = Celery(
    "bike_shop",
    broker=get_settings().redis_url,
    backend=get_settings().redis_url,
    include=["app.workers.chatbot_tasks"],
)
celery_app.autodiscover_tasks(["app.workers"])
