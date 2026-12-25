"""Order mails are queued by task name for TV4's worker; a broken broker never breaks the caller."""

import pytest

from app.modules.orders import notify
from app.workers.celery_app import celery_app


def test_enqueues_task_by_name(monkeypatch):
    calls = []
    monkeypatch.setattr(celery_app, "send_task", lambda *a, **kw: calls.append((a, kw)))

    notify.enqueue_order_email(42, "order_paid")

    [(args, kwargs)] = calls
    assert args == ("notifications.send_order_email",)
    assert kwargs.pop("connection") is not None  # its own connection, with short timeouts
    # ignore_result: otherwise Celery waits on the result backend, with no useful limit.
    assert kwargs == {
        "kwargs": {"order_id": 42, "kind": "order_paid"},
        "retry": False,
        "ignore_result": True,
    }


def test_broker_error_is_logged_not_raised(monkeypatch, caplog):
    def broken(*_a, **_kw):
        raise ConnectionError("redis down")

    monkeypatch.setattr(celery_app, "send_task", broken)

    notify.enqueue_order_email(42, "order_paid")

    assert "order_paid" in caplog.text and "42" in caplog.text


def test_unknown_kind_is_refused():
    with pytest.raises(ValueError):
        notify.enqueue_order_email(42, "hello")
