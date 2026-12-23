from .factories import add_brand, add_category


async def test_categories_tree_roots_and_children(api, session_factory):
    f = session_factory
    xe = await add_category(f, "xe-dap", "Xe đạp")
    await add_category(f, "road", "Xe đạp road", parent=xe)
    await add_category(f, "mtb", "Xe đạp mtb", parent=xe)
    await add_category(f, "phu-kien", "Phụ kiện")

    r = await api.get("/api/categories")
    assert r.status_code == 200
    roots = r.json()
    assert [n["slug"] for n in roots] == ["xe-dap", "phu-kien"]
    assert [c["slug"] for c in roots[0]["children"]] == ["road", "mtb"]
    assert roots[0]["children"][0]["children"] == []
    assert set(roots[0]) == {"id", "name", "slug", "children"}


async def test_categories_leaf_without_parent_is_root(api, session_factory):
    await add_category(session_factory, "orphan", "Lẻ")
    assert [n["slug"] for n in (await api.get("/api/categories")).json()] == ["orphan"]


async def test_brands_sorted_by_name(api, session_factory):
    f = session_factory
    await add_brand(f, "nordway", "Nordway")
    await add_brand(f, "aerion", "Aerion")
    body = (await api.get("/api/brands")).json()
    assert [b["name"] for b in body] == ["Aerion", "Nordway"]
    assert set(body[0]) == {"id", "name", "slug", "logo_url"}
