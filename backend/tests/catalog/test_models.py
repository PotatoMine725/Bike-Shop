import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.modules.catalog.models import Brand, Category

# Test data uses this prefix so it never collides with slugs from seed/catalog.json.
PREFIX = "test-"


def category(slug: str = "road", name: str = "Xe đạp road", parent_id: int | None = None):
    return Category(name=name, slug=f"{PREFIX}{slug}", parent_id=parent_id)


def brand(slug: str = "aerion", name: str = "Aerion", logo_url: str | None = None):
    return Brand(name=name, slug=f"{PREFIX}{slug}", logo_url=logo_url)


async def test_category_parent_child(db_session):
    root = category("xe-dap", "Xe đạp")
    db_session.add(root)
    await db_session.flush()
    child = category("road", "Xe đạp road", parent_id=root.id)
    db_session.add(child)
    await db_session.flush()
    db_session.expire_all()

    got_root = await db_session.scalar(select(Category).where(Category.id == root.id))
    got_child = await db_session.scalar(select(Category).where(Category.id == child.id))
    assert (got_root.name, got_root.slug, got_root.parent_id) == ("Xe đạp", "test-xe-dap", None)
    assert (got_child.name, got_child.slug, got_child.parent_id) == (
        "Xe đạp road",
        "test-road",
        root.id,
    )


async def test_brand_roundtrip(db_session):
    with_logo = brand("aerion", "Aerion", logo_url="https://example.com/aerion.png")
    without_logo = brand("lumio", "Lumio")
    db_session.add_all([with_logo, without_logo])
    await db_session.flush()
    db_session.expire_all()

    rows = {b.slug: b for b in await db_session.scalars(select(Brand))}
    assert rows["test-aerion"].name == "Aerion"
    assert rows["test-aerion"].logo_url == "https://example.com/aerion.png"
    assert rows["test-lumio"].logo_url is None


async def test_category_slug_unique(db_session):
    db_session.add(category("road"))
    await db_session.flush()
    db_session.add(category("road", "Tên khác"))
    with pytest.raises(IntegrityError):
        await db_session.flush()


async def test_brand_slug_unique(db_session):
    db_session.add(brand("aerion"))
    await db_session.flush()
    db_session.add(brand("aerion", "Tên khác"))
    with pytest.raises(IntegrityError):
        await db_session.flush()
