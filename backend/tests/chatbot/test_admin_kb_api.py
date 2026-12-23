import httpx
import pytest
from sqlalchemy import func, select, text, update

from app.core.security import create_access_token
from app.main import app
from app.modules.auth.models import Role, User, UserRole
from app.modules.chatbot import admin_router
from app.modules.chatbot.chunker import document_hash
from app.modules.chatbot.cli import seed_kb
from app.modules.chatbot.models import KbChunk, KbDocument
from app.modules.chatbot.size_chart import KB_DIR

from .fakes import uid

BASE = "/api/admin/kb-documents"


def auth(user_id: str) -> dict[str, str]:
    """A token as /api/auth/login issues it; the role is not in it but in `user_roles`."""
    return {"Authorization": f"Bearer {create_access_token(user_id, 'user-' + user_id[-4:])}"}


ADMIN = auth(uid(5))
CUSTOMER = auth(uid(1))


async def seed_users(factory) -> None:
    async with factory() as s:
        s.add_all([Role(name="admin"), Role(name="customer")])
        s.add_all([User(id=uid(1), username="customer"), User(id=uid(5), username="admin")])
        await s.flush()
        s.add_all(
            [
                UserRole(user_id=uid(1), role_name="customer"),
                UserRole(user_id=uid(5), role_name="admin"),
            ]
        )
        await s.commit()


async def drop_users(factory) -> None:
    async with factory() as s:
        await s.execute(text("TRUNCATE users CASCADE"))
        await s.execute(text("DELETE FROM roles WHERE name IN ('admin', 'customer')"))
        await s.commit()


@pytest.fixture
async def api(session_factory, monkeypatch):
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(admin_router, "enqueue_reindex", lambda t, i: sent.append((t, str(i))))
    app.state.session_factory = session_factory
    await drop_users(session_factory)
    await seed_users(session_factory)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        c.sent = sent  # type: ignore[attr-defined]
        yield c
    await drop_users(session_factory)


async def create(api, title="Bảo hành thế nào?", content="5 năm.", source_type="faq", **kw):
    res = await api.post(
        BASE,
        json={"source_type": source_type, "title": title, "content": content, **kw},
        headers=ADMIN,
    )
    assert res.status_code == 201, res.text
    return res.json()


async def seeded(session_factory) -> None:
    await seed_kb(session_factory, KB_DIR, enqueue=lambda *_: None)


async def doc_id(factory, source_type, source_id) -> int:
    async with factory() as s:
        return await s.scalar(
            select(KbDocument.id).where(
                KbDocument.source_type == source_type, KbDocument.source_id == source_id
            )
        )


async def test_customer_gets_403_and_guest_401(api):
    assert (await api.get(BASE)).status_code == 401
    res = await api.get(BASE, headers=CUSTOMER)
    assert res.status_code == 403 and res.json()["code"] == "forbidden"
    assert (await api.post(BASE, json={}, headers=CUSTOMER)).status_code == 403
    assert (await api.get(BASE, headers=ADMIN)).status_code == 200


async def test_create_faq_generates_slug_and_enqueues_reindex(api):
    out = await create(api, "Bảo hành bao lâu?")
    assert out["source_id"] == "bao-hanh-bao-lau" and out["source_type"] == "faq"
    assert out["indexed"] is False and out["updated_by"] == uid(5) and out["is_active"] is True
    assert api.sent == [("faq", "bao-hanh-bao-lau")]  # sent after the commit: row is visible
    assert (await api.get(f"{BASE}/{out['id']}", headers=ADMIN)).json()[
        "title"
    ] == "Bảo hành bao lâu?"


async def test_duplicate_title_gets_suffix(api):
    first = await create(api, "Đổi trả")
    second = await create(api, "Đổi trả")
    third = await create(api, "Đổi trả", source_type="policy")  # other type: own namespace
    assert [first["source_id"], second["source_id"], third["source_id"]] == [
        "doi-tra",
        "doi-tra-2",
        "doi-tra",
    ]


async def test_reserved_slugs_are_never_generated(api, session_factory):
    out = await create(api, "Liên hệ", source_type="policy")
    assert out["source_id"] == "lien-he-2"
    guide = await create(api, "Bảng size", source_type="guide")
    assert guide["source_id"] == "bang-size-2"


async def test_title_change_keeps_source_id(api):
    out = await create(api, "Giao hàng")
    res = await api.patch(f"{BASE}/{out['id']}", json={"title": "Phí giao hàng"}, headers=ADMIN)
    assert res.status_code == 200 and res.json()["source_id"] == "giao-hang"
    assert res.json()["title"] == "Phí giao hàng"
    assert api.sent[-1] == ("faq", "giao-hang")


async def test_patch_cannot_change_source_type_or_id(api):
    out = await create(api)
    for body in ({"source_type": "policy"}, {"source_id": "x"}):
        res = await api.patch(f"{BASE}/{out['id']}", json=body, headers=ADMIN)
        assert res.status_code == 422 and res.json()["code"] == "validation_error"


@pytest.mark.parametrize(
    "body",
    [
        {"source_type": "faq", "title": "", "content": "x"},
        {"source_type": "faq", "title": "x" * 201, "content": "x"},
        {"source_type": "faq", "title": "x", "content": ""},
        {"source_type": "faq", "title": "x", "content": "x" * 20_001},
        {"source_type": "faq", "title": "x"},
        {"source_type": "blog", "title": "x", "content": "x"},
    ],
)
async def test_validation_limits(api, body):
    res = await api.post(BASE, json=body, headers=ADMIN)
    assert res.status_code == 422 and res.json()["code"] == "validation_error"


async def test_boundary_sizes_accepted(api):
    await create(api, "t" * 200, "c" * 20_000)


async def test_source_type_product_rejected_422(api, session_factory):
    res = await api.post(
        BASE, json={"source_type": "product", "title": "x", "content": "x"}, headers=ADMIN
    )
    assert res.status_code == 422
    assert (await api.get(f"{BASE}?source_type=product", headers=ADMIN)).status_code == 422
    async with session_factory() as s:  # a product document is invisible to this API
        s.add(
            KbDocument(
                source_type="product", source_id="1", title="p", content="p", content_hash="h"
            )
        )
        await s.commit()
    pid = await doc_id(session_factory, "product", "1")
    assert (await api.get(f"{BASE}/{pid}", headers=ADMIN)).status_code == 404
    assert (await api.delete(f"{BASE}/{pid}", headers=ADMIN)).status_code == 404
    assert (await api.get(BASE, headers=ADMIN)).json()["total"] == 0


async def add_chunk(factory, doc_id_: int, indexed_hash: str | None = "x") -> None:
    async with factory() as s:
        s.add(KbChunk(document_id=doc_id_, chunk_index=0, content="c", embedding=[0.1] * 1024))
        await s.execute(
            update(KbDocument).where(KbDocument.id == doc_id_).values(indexed_hash=indexed_hash)
        )
        await s.commit()


async def chunk_count(factory) -> int:
    async with factory() as s:
        return await s.scalar(select(func.count()).select_from(KbChunk))


async def test_deactivate_removes_chunks(api, session_factory):
    out = await create(api)
    await add_chunk(session_factory, out["id"])
    res = await api.patch(f"{BASE}/{out['id']}", json={"is_active": False}, headers=ADMIN)
    assert res.status_code == 200 and res.json()["is_active"] is False
    assert res.json()["indexed"] is True  # nothing left to index
    assert await chunk_count(session_factory) == 0
    again = await api.patch(f"{BASE}/{out['id']}", json={"is_active": True}, headers=ADMIN)
    assert again.json()["indexed"] is False and api.sent[-1][0] == "faq"


async def test_delete_removes_chunks(api, session_factory):
    out = await create(api)
    await add_chunk(session_factory, out["id"])
    assert (await api.delete(f"{BASE}/{out['id']}", headers=ADMIN)).status_code == 204
    assert await chunk_count(session_factory) == 0
    assert (await api.get(f"{BASE}/{out['id']}", headers=ADMIN)).status_code == 404


async def test_lien_he_cannot_delete_or_deactivate_but_can_edit_content(api, session_factory):
    await seeded(session_factory)
    lid = await doc_id(session_factory, "policy", "lien-he")
    res = await api.delete(f"{BASE}/{lid}", headers=ADMIN)
    assert res.status_code == 409 and res.json()["code"] == "protected_document"
    res = await api.patch(f"{BASE}/{lid}", json={"is_active": False}, headers=ADMIN)
    assert res.status_code == 409 and res.json()["code"] == "protected_document"
    res = await api.patch(f"{BASE}/{lid}", json={"content": "Hotline: 0909 999 999"}, headers=ADMIN)
    assert res.status_code == 200 and res.json()["content"] == "Hotline: 0909 999 999"
    assert res.json()["is_active"] is True


async def test_bang_size_rejects_post_patch_delete_with_managed_document_but_readable(
    api, session_factory
):
    await seeded(session_factory)
    bid = await doc_id(session_factory, "guide", "bang-size")
    assert (await api.get(f"{BASE}/{bid}", headers=ADMIN)).status_code == 200
    for call in (
        api.patch(f"{BASE}/{bid}", json={"content": "x"}, headers=ADMIN),
        api.delete(f"{BASE}/{bid}", headers=ADMIN),
        api.post(f"{BASE}/{bid}/reindex", headers=ADMIN),
    ):
        res = await call
        assert res.status_code == 409 and res.json()["code"] == "managed_document"
    assert api.sent == []


async def test_indexed_flag_false_until_job_sets_indexed_hash(api, session_factory):
    out = await create(api, "Câu hỏi", "Trả lời")
    assert out["indexed"] is False
    async with session_factory() as s:
        await s.execute(
            update(KbDocument)
            .where(KbDocument.id == out["id"])
            .values(indexed_hash=document_hash("Câu hỏi", "Trả lời"))
        )
        await s.commit()
    assert (await api.get(f"{BASE}/{out['id']}", headers=ADMIN)).json()["indexed"] is True
    res = await api.patch(f"{BASE}/{out['id']}", json={"content": "Trả lời mới"}, headers=ADMIN)
    assert res.json()["indexed"] is False  # content changed, job has not caught up


async def test_list_filters_and_search_by_title(api):
    a = await create(api, "Bảo hành khung", source_type="policy")
    await create(api, "Giao hàng nhanh", source_type="faq")
    await create(api, "Chọn size", source_type="guide")
    everything = (await api.get(BASE, headers=ADMIN)).json()
    assert everything["total"] == 3 and everything["page"] == 1
    assert everything["items"][0]["title"] == "Chọn size"  # most recently updated first
    only_policy = (await api.get(f"{BASE}?source_type=policy", headers=ADMIN)).json()
    assert [i["id"] for i in only_policy["items"]] == [a["id"]]
    found = (await api.get(f"{BASE}?q=giao", headers=ADMIN)).json()
    assert [i["title"] for i in found["items"]] == ["Giao hàng nhanh"]
    page2 = (await api.get(f"{BASE}?size=2&page=2", headers=ADMIN)).json()
    assert len(page2["items"]) == 1 and page2["total"] == 3
    assert (await api.get(f"{BASE}?size=1000", headers=ADMIN)).status_code == 422


async def test_force_reindex_enqueues(api):
    out = await create(api)
    api.sent.clear()
    res = await api.post(f"{BASE}/{out['id']}/reindex", headers=ADMIN)
    assert res.status_code == 202 and api.sent == [("faq", out["source_id"])]
    assert (await api.post(f"{BASE}/99999/reindex", headers=ADMIN)).status_code == 404
