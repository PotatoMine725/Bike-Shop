from celery import Celery

from app.core.config import get_settings

celery_app = Celery("bike_shop", broker=get_settings().redis_url, backend=get_settings().redis_url)
celery_app.autodiscover_tasks(["app.workers"])
