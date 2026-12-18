import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant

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
    root_id, child_id = root.id, child.id
    db_session.expire_all()

    got_root = await db_session.scalar(select(Category).where(Category.id == root_id))
    got_child = await db_session.scalar(select(Category).where(Category.id == child_id))
    assert (got_root.name, got_root.slug, got_root.parent_id) == ("Xe đạp", "test-xe-dap", None)
    assert (got_child.name, got_child.slug, got_child.parent_id) == (
        "Xe đạp road",
        "test-road",
        root_id,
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


async def make_product(session, slug: str = "aerion-r7", **kw) -> Product:
    """A product with its own category and brand (slugs derived from `slug`)."""
    cat, br = category(f"cat-{slug}"), brand(f"brand-{slug}")
    session.add_all([cat, br])
    await session.flush()
    fields = {
        "category_id": cat.id,
        "brand_id": br.id,
        "name": "Aerion R7 Carbon",
        "slug": f"{PREFIX}{slug}",
        "type": "bike",
        "description": "Xe road khung carbon",
        "specs": {"Khung": "Carbon", "Bộ truyền động": {"hãng": "Shimano", "cấp": 105}},
        "min_price": 38_500_000,
    }
    product = Product(**{**fields, **kw})
    session.add(product)
    await session.flush()
    return product


def variant(product_id: int, sku: str = "R7-M-DEN", **kw) -> ProductVariant:
    fields = {
        "product_id": product_id,
        "sku": f"{PREFIX}{sku}",
        "attributes": {"size": "M", "color": "Đen"},
        "price": 38_500_000,
        "stock": 5,
    }
    return ProductVariant(**{**fields, **kw})


async def test_full_catalog_roundtrip(db_session):
    product = await make_product(db_session)
    v1 = variant(product.id, "R7-M-DEN", compare_at_price=42_000_000, weight_g=8400)
    v2 = variant(product.id, "R7-L-DO", attributes={"size": "L", "color": "Đỏ"}, stock=0)
    db_session.add_all([v1, v2])
    await db_session.flush()
    db_session.add_all(
        [
            ProductImage(product_id=product.id, url="/img/1.jpg", sort_order=0),
            ProductImage(product_id=product.id, variant_id=v2.id, url="/img/2.jpg", sort_order=1),
        ]
    )
    await db_session.flush()
    product_id, v2_id = product.id, v2.id
    db_session.expire_all()

    got = await db_session.get(Product, product_id)
    assert got.name == "Aerion R7 Carbon"
    assert got.type == "bike"
    assert got.min_price == 38_500_000
    assert got.specs == {"Khung": "Carbon", "Bộ truyền động": {"hãng": "Shimano", "cấp": 105}}
    assert got.is_active is True  # server default
    assert got.avg_rating is None
    assert got.created_at.tzinfo is not None and got.updated_at.tzinfo is not None

    variants = {
        v.sku: v
        for v in await db_session.scalars(select(ProductVariant).order_by(ProductVariant.id))
    }
    first, second = variants[f"{PREFIX}R7-M-DEN"], variants[f"{PREFIX}R7-L-DO"]
    assert first.attributes == {"size": "M", "color": "Đen"}
    assert (first.price, first.compare_at_price, first.stock, first.weight_g) == (
        38_500_000,
        42_000_000,
        5,
        8400,
    )
    assert second.attributes == {"size": "L", "color": "Đỏ"}
    assert (second.compare_at_price, second.weight_g) == (None, None)

    images = list(await db_session.scalars(select(ProductImage).order_by(ProductImage.sort_order)))
    assert [(i.url, i.variant_id) for i in images] == [
        ("/img/1.jpg", None),
        ("/img/2.jpg", v2_id),
    ]


async def test_sku_unique(db_session):
    product = await make_product(db_session)
    db_session.add(variant(product.id, "DUP"))
    await db_session.flush()
    db_session.add(variant(product.id, "DUP"))
    with pytest.raises(IntegrityError):
        await db_session.flush()


async def test_product_slug_unique(db_session):
    await make_product(db_session, "same")
    other_cat, other_brand = category("other-cat"), brand("other-brand")
    db_session.add_all([other_cat, other_brand])
    await db_session.flush()
    db_session.add(
        Product(
            category_id=other_cat.id,
            brand_id=other_brand.id,
            name="Khác",
            slug=f"{PREFIX}same",
            type="part",
            description="",
            min_price=1,
        )
    )
    with pytest.raises(IntegrityError):
        await db_session.flush()


@pytest.mark.parametrize(
    ("target", "field", "value"),
    [
        ("variant", "stock", -1),
        ("variant", "price", -1),
        ("product", "type", "car"),
    ],
)
async def test_check_constraints(db_session, target, field, value):
    if target == "product":
        with pytest.raises(IntegrityError):
            await make_product(db_session, **{field: value})
        return
    product = await make_product(db_session)
    db_session.add(variant(product.id, **{field: value}))
    with pytest.raises(IntegrityError):
        await db_session.flush()


async def _count(session, table: str, where: str, **params) -> int:
    return await session.scalar(text(f"SELECT count(*) FROM {table} WHERE {where}"), params)


async def test_delete_category_or_brand_with_products_is_rejected(db_session):
    product = await make_product(db_session, "keep")
    for table, column in (("categories", "category_id"), ("brands", "brand_id")):
        with pytest.raises(IntegrityError):
            async with db_session.begin_nested():  # roll back to the savepoint on failure
                await db_session.execute(
                    text(
                        f"DELETE FROM {table} "
                        f"WHERE id = (SELECT {column} FROM products WHERE id = :p)"
                    ),
                    {"p": product.id},
                )


async def test_delete_product_cascades_to_variants_and_images(db_session):
    product = await make_product(db_session)
    v = variant(product.id)
    db_session.add(v)
    await db_session.flush()
    db_session.add(ProductImage(product_id=product.id, variant_id=v.id, url="/i.jpg"))
    await db_session.flush()

    await db_session.execute(text("DELETE FROM products WHERE id = :p"), {"p": product.id})
    assert await _count(db_session, "product_variants", "product_id = :p", p=product.id) == 0
    assert await _count(db_session, "product_images", "product_id = :p", p=product.id) == 0


async def test_delete_variant_nulls_image_variant_id(db_session):
    product = await make_product(db_session)
    v = variant(product.id)
    db_session.add(v)
    await db_session.flush()
    image = ProductImage(product_id=product.id, variant_id=v.id, url="/i.jpg")
    db_session.add(image)
    await db_session.flush()

    await db_session.execute(text("DELETE FROM product_variants WHERE id = :v"), {"v": v.id})
    row = (
        await db_session.execute(
            text("SELECT variant_id FROM product_images WHERE id = :i"), {"i": image.id}
        )
    ).one()
    assert row.variant_id is None  # the image itself survives


async def _timestamps(session, product_id: int):
    return (
        await session.execute(
            text("SELECT created_at, updated_at FROM products WHERE id = :p"), {"p": product_id}
        )
    ).one()


async def test_updated_at_bumps_on_raw_sql_update(db_session):
    product = await make_product(db_session)
    before = await _timestamps(db_session, product.id)

    await db_session.execute(
        text("UPDATE products SET name = 'Đổi tên' WHERE id = :p"), {"p": product.id}
    )
    after = await _timestamps(db_session, product.id)

    assert after.updated_at > before.updated_at
    assert after.created_at == before.created_at


async def test_updated_at_bumps_on_orm_update(db_session):
    product = await make_product(db_session)
    before = await _timestamps(db_session, product.id)

    product.description = "Mô tả mới"
    await db_session.flush()
    after = await _timestamps(db_session, product.id)

    assert after.updated_at > before.updated_at


async def test_updated_at_is_readable_from_the_orm_after_update(db_session):
    """Reading the attribute after an async flush must not trigger implicit IO."""
    product = await make_product(db_session)
    before = product.updated_at

    product.description = "Mô tả mới"
    await db_session.flush()

    assert product.updated_at > before
