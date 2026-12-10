# Celery application configuration for optional asynchronous processing.

from celery import Celery

from app.core.config import get_settings

settings = get_settings()
# Broker/result settings remain configurable so the worker can be disabled locally.
celery_app = Celery(
    "ai_analyst",
    broker=settings.celery_broker_url or settings.redis_url,
    backend=settings.celery_result_backend or settings.redis_url,
)
celery_app.conf.update(
    task_track_started=True,
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    task_acks_late=True,
    worker_prefetch_multiplier=1,
)

# Import task modules so the worker registers them.
from app.workers import tasks  # noqa: E402,F401
