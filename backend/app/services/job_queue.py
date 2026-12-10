# Redis availability checks and background-task enqueue helpers.

from typing import Any

from app.core.config import get_settings


def redis_available() -> bool:
    # Probe Redis quickly so local development can continue without a worker service.
    try:
        from redis import Redis

        client = Redis.from_url(
            get_settings().redis_url,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
        )
        return bool(client.ping())
    except Exception:
        return False


def enqueue_task(task: Any, args: list[str], task_id: str) -> bool:
    # Queue only when Redis is reachable; callers can use a synchronous fallback otherwise.
    if not redis_available():
        return False
    task.apply_async(args=args, task_id=task_id)
    return True
