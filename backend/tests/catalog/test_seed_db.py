"""Loading seed/catalog.json into the database. Uses committing sessions, so the
`session_factory` fixture empties the catalog tables before and after each test."""

import json

from sqlalchemy import func, select

from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant
from app.modules.catalog.seed import DEFAULT_SEED_PATH, seed_catalog


def raw_products() -> list[dict]:
    return json.loads(DEFAULT_SEED_PATH.read_text(encoding="utf-8"))


async def count(factory, model) -> int:
    async with factory() as s:
        return await s.scalar(select(func.count()).select_from(model))


async def test_seed_counts(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    raw = raw_products()
    assert await count(session_factory, Product) == 30
    assert await count(session_factory, Brand) == 7
    assert await count(session_factory, ProductVariant) == 143
    assert await count(session_factory, Category) == 11  # 9 leaves + 2 parents
    assert await count(session_factory, ProductImage) == sum(len(p["images"]) for p in raw)


async def test_seed_keeps_ids_slugs_and_skus(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    raw = raw_products()
    async with session_factory() as s:
        products = {p.id: p.slug for p in await s.scalars(select(Product))}
        variants = {v.id: v.sku for v in await s.scalars(select(ProductVariant))}
    assert products == {p["id"]: p["slug"] for p in raw}
    assert variants == {v["id"]: v["sku"] for p in raw for v in p["variants"]}


async def test_seed_min_price_is_lowest_variant_price(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    async with session_factory() as s:
        for product in await s.scalars(select(Product)):
            lowest = await s.scalar(
                select(func.min(ProductVariant.price)).where(
                    ProductVariant.product_id == product.id
                )
            )
            assert product.min_price == lowest, product.slug


async def test_seed_images_flags_and_json(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    raw = {p["id"]: p for p in raw_products()}
    async with session_factory() as s:
        images = await s.scalars(
            select(ProductImage)
            .where(ProductImage.product_id == 1)
            .order_by(ProductImage.sort_order)
        )
        images = list(images)
        assert [i.url for i in images] == raw[1]["images"]
        assert [i.sort_order for i in images] == list(range(len(images)))
        assert all(i.variant_id is None for i in images)

        hidden = await s.get(Product, 30)
        assert hidden.is_active is False
        first = await s.get(Product, 1)
        assert first.is_active is True and first.specs == raw[1]["specs"]
        assert await s.scalar(select(func.count()).where(Product.avg_rating.is_not(None))) == 0


async def test_seed_sets_parent_categories(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    async with session_factory() as s:
        by_slug = {c.slug: c for c in await s.scalars(select(Category))}
    assert by_slug["xe-dap"].parent_id is None
    assert by_slug["road"].parent_id == by_slug["xe-dap"].id
    assert by_slug["helmet"].parent_id == by_slug["phu-kien"].id


async def test_insert_after_seed_does_not_clash_on_ids(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    async with session_factory() as s:
        template = await s.get(Product, 1)
        product = Product(
            category_id=template.category_id,
            brand_id=template.brand_id,
            name="Sản phẩm mới",
            slug="test-new-product",
            type="bike",
            min_price=1,
        )
        s.add(product)
        await s.flush()
        variant = ProductVariant(product_id=product.id, sku="test-new-sku", price=1)
        s.add(variant)
        await s.flush()  # a stale sequence would raise a duplicate-key error here
        assert product.id > 30 and variant.id > 143
