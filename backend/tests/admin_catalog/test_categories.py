from types import SimpleNamespace

from app.modules.catalog.admin_service import category_types

from .conftest import add_category


async def test_type_comes_from_the_root(api, admin, session_factory):
    bike = await add_category(session_factory, "xe-dap")
    road = await add_category(session_factory, "road", bike)
    await add_category(session_factory, "gravel", road)
    accessory = await add_category(session_factory, "phu-kien")
    await add_category(session_factory, "light", accessory)
    part = await add_category(session_factory, "linh-kien")
    await add_category(session_factory, "brake", part)
    other = await add_category(session_factory, "khac")
    await add_category(session_factory, "abc", other)

    r = await api.get("/api/admin/categories", headers=admin)

    assert r.status_code == 200
    assert {c["slug"]: c["type"] for c in r.json()} == {
        "xe-dap": "bike",
        "road": "bike",
        "gravel": "bike",
        "phu-kien": "accessory",
        "light": "accessory",
        "linh-kien": "part",
        "brake": "part",
        "khac": None,
        "abc": None,
    }
    assert [c["id"] for c in r.json()] == sorted(c["id"] for c in r.json())
    assert r.json()[1] == {
        "id": road,
        "name": "Category road",
        "slug": "road",
        "parent_id": bike,
        "type": "bike",
    }


def test_cycle_has_no_type():
    rows = [
        SimpleNamespace(id=1, slug="a", parent_id=2),
        SimpleNamespace(id=2, slug="b", parent_id=1),
    ]

    assert category_types(rows) == {1: None, 2: None}
