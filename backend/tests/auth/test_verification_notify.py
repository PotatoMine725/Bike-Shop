"""The verification mail is queued by task name; the task that sends it is not part of this code."""

from app.modules.auth import notify
from app.workers.celery_app import celery_app


def test_enqueues_task_by_name(monkeypatch):
    calls = []
    monkeypatch.setattr(celery_app, "send_task", lambda *a, **kw: calls.append((a, kw)))

    notify.enqueue_verification_email("u-1", "bao@example.com", "secret-token")

    [(args, kwargs)] = calls
    assert args == ("notifications.send_verification_email",)
    assert kwargs.pop("connection") is not None
    assert kwargs == {
        "kwargs": {"user_id": "u-1", "email": "bao@example.com", "token": "secret-token"},
        "retry": False,
        "expires": 24 * 3600,
        "ignore_result": True,
    }


def test_broker_error_is_logged_without_the_token_or_address(monkeypatch, caplog):
    def broken(*_a, **_kw):
        raise ConnectionError("redis down")

    monkeypatch.setattr(celery_app, "send_task", broken)

    notify.enqueue_verification_email("u-1", "bao@example.com", "secret-token")

    assert "u-1" in caplog.text
    assert "secret-token" not in caplog.text and "bao@example.com" not in caplog.text
