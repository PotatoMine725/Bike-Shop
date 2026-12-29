"""Queueing a mail against a real broker: the job arrives, and a broker that does not answer
costs a few seconds at most (a fresh process, so no connection or backend is cached)."""

import os
import subprocess
import sys
import time

import redis

from app.core.config import get_settings
from app.modules.orders import notify
from tests.silent_broker import silent_broker

SCRIPT = """
import time
from app.modules.orders import notify
start = time.perf_counter()
notify.enqueue_order_email(42, "order_paid")
print(time.perf_counter() - start)
"""


def test_job_reaches_the_queue():
    broker = redis.from_url(get_settings().redis_url)
    broker.delete("celery")

    notify.enqueue_order_email(42, "order_paid")

    [message] = broker.lrange("celery", 0, -1)
    assert b"notifications.send_order_email" in message
    broker.delete("celery")


def test_unreachable_broker_gives_up_quickly():
    env = {**os.environ, "REDIS_URL": "redis://127.0.0.1:1/0", "PYTHONPATH": "."}

    start = time.perf_counter()
    done = subprocess.run(
        [sys.executable, "-c", SCRIPT], env=env, capture_output=True, text=True, timeout=60
    )

    assert done.returncode == 0, done.stderr
    assert float(done.stdout.strip().splitlines()[-1]) < 8, time.perf_counter() - start
    assert "could not queue order_paid mail for order 42" in done.stderr


def test_silent_broker_gives_up_quickly():
    """The connection succeeds and nothing comes back: only the socket timeout ends the wait."""
    with silent_broker() as url:
        env = {**os.environ, "REDIS_URL": url, "PYTHONPATH": "."}
        done = subprocess.run(
            [sys.executable, "-c", SCRIPT], env=env, capture_output=True, text=True, timeout=30
        )

    assert done.returncode == 0, done.stderr
    assert float(done.stdout.strip().splitlines()[-1]) < 8
    assert "could not queue order_paid mail for order 42" in done.stderr
