"""The chatbot index follows product changes, not price or stock."""

import asyncio

from app.modules.chatbot import indexing
from app.modules.chatbot.indexing import enqueue_reindex as real_enqueue
from app.workers.celery_app import celery_app
from tests.orders.conftest import count, fetch_all

URL = "/api/admin/products"


async def test_create_and_update_enqueue_once(api, admin, new_product, reindexed):
    created = (await api.post(URL, json=new_product, headers=admin)).json()
    job = ("product", str(created["id"]))
    assert reindexed == [job]

    r = await api.patch(f"{URL}/{created['id']}", json={"name": "B"}, headers=admin)

    assert r.status_code == 200
    assert reindexed == [job, job]


async def test_enqueued_after_commit(api, admin, session_factory, new_product, monkeypatch):
    seen = []

    def read_name(kind: str, product_id: int) -> None:  # runs in a worker thread
        sql = "SELECT name FROM products WHERE id = :id"
        seen.append(asyncio.run(fetch_all(session_factory, sql, id=product_id)))

    monkeypatch.setattr(indexing, "enqueue_reindex", read_name)

    product = (await api.post(URL, json=new_product, headers=admin)).json()
    await api.patch(f"{URL}/{product['id']}", json={"name": "Tên mới"}, headers=admin)

    assert seen == [[(new_product["name"],)], [("Tên mới",)]]


async def test_failed_requests_do_not_enqueue(api, admin, new_product, reindexed):
    product = (await api.post(URL, json=new_product, headers=admin)).json()
    path = f"{URL}/{product['id']}"
    reindexed.clear()

    statuses = [
        (await api.post(URL, json=new_product, headers=admin)).status_code,
        (await api.post(URL, json=new_product | {"brand_id": 999}, headers=admin)).status_code,
        (await api.patch(path, json={"is_active": True}, headers=admin)).status_code,
        (await api.patch(f"{URL}/999", json={"name": "A"}, headers=admin)).status_code,
        (await api.patch(path, json={}, headers=admin)).status_code,
    ]

    assert statuses == [409, 422, 409, 404, 200]
    assert reindexed == []


async def test_broker_down_still_saves(api, admin, session_factory, new_product, monkeypatch):
    attempts = []

    def refuse(*args, **kwargs):
        attempts.append(args)
        raise ConnectionError("broker down")

    monkeypatch.setattr(indexing, "enqueue_reindex", real_enqueue)
    monkeypatch.setattr(celery_app, "send_task", refuse)

    r = await api.post(URL, json=new_product, headers=admin)

    assert r.status_code == 201
    assert len(attempts) == 1
    assert await count(session_factory, "products") == 1


async def test_variant_changes_do_not_enqueue(api, admin, catalog, reindexed):
    """The index has no price and no stock."""
    body = {"product_id": await catalog.product(), "sku": "A", "price": 1}

    created = await api.post("/api/admin/variants", json=body, headers=admin)
    path = f"/api/admin/variants/{created.json()['id']}"
    changed = await api.patch(path, json={"price": 2}, headers=admin)

    assert (created.status_code, changed.status_code) == (201, 200)
    assert reindexed == []
