"""Loading seed/catalog.json into the database. Uses committing sessions, so the
`session_factory` fixture empties the catalog tables before and after each test."""

import json
import os
import subprocess
import sys

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant
from app.modules.catalog.seed import DEFAULT_SEED_PATH, SeedError, seed_catalog

from .conftest import BACKEND, CATALOG_TABLES, alembic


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


async def row_counts(factory) -> dict[str, int]:
    return {
        m.__tablename__: await count(factory, m)
        for m in (Category, Brand, Product, ProductVariant, ProductImage)
    }


async def updated_at_by_id(factory) -> dict[int, object]:
    async with factory() as s:
        return {p.id: p.updated_at for p in await s.scalars(select(Product))}


async def test_seed_twice_keeps_row_counts_and_ids(session_factory):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    first_counts = await row_counts(session_factory)
    async with session_factory() as s:
        first_ids = sorted(await s.scalars(select(ProductVariant.id)))

    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    assert await row_counts(session_factory) == first_counts
    async with session_factory() as s:
        assert sorted(await s.scalars(select(ProductVariant.id))) == first_ids


async def test_reseeding_unchanged_file_keeps_updated_at(session_factory):
    """The chatbot reindexes products whose updated_at moved; a no-op reseed must not
    make it reindex the whole catalog."""
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    before = await updated_at_by_id(session_factory)

    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    assert await updated_at_by_id(session_factory) == before


async def test_reseeding_changed_product_bumps_only_that_product(session_factory, tmp_path):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    before = await updated_at_by_id(session_factory)

    changed = raw_products()
    changed[0]["name"] = changed[0]["name"] + " (đổi tên)"
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(changed, ensure_ascii=False), encoding="utf-8")
    await seed_catalog(session_factory, path)

    after = await updated_at_by_id(session_factory)
    assert after[changed[0]["id"]] > before[changed[0]["id"]]
    assert {i: t for i, t in after.items() if i != changed[0]["id"]} == {
        i: t for i, t in before.items() if i != changed[0]["id"]
    }


async def test_bad_row_loads_nothing(session_factory, tmp_path):
    """One product breaks a database constraint: the whole seed must roll back."""
    products = raw_products()[:3]
    products[2]["variants"][0]["stock"] = -1  # violates CHECK stock >= 0
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")

    with pytest.raises(IntegrityError):
        await seed_catalog(session_factory, path)

    assert set((await row_counts(session_factory)).values()) == {0}


async def test_seed_asks_for_migration_when_tables_are_missing(session_factory):
    try:
        alembic("downgrade", "a1c3d5e7f901")
        with pytest.raises(SeedError) as err:
            await seed_catalog(session_factory, DEFAULT_SEED_PATH)
        assert "alembic upgrade head" in str(err.value)
    finally:
        alembic("upgrade", "head")
    async with session_factory() as s:  # the schema is back, so the fixture can clean up
        for table in CATALOG_TABLES:
            assert await s.scalar(text("SELECT to_regclass(:t)"), {"t": table}) is not None


def run_seed_command(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "app.modules.catalog.seed", *args],
        cwd=BACKEND,
        env={**os.environ},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


async def test_command_seeds_catalog_and_prints_counts(session_factory):
    result = run_seed_command()

    assert result.returncode == 0, result.stderr
    assert await count(session_factory, Product) == 30
    assert await count(session_factory, ProductVariant) == 143
    assert "products" in result.stdout and "30" in result.stdout


async def test_command_reports_bad_file_without_traceback(session_factory, tmp_path):
    products = raw_products()[:2]
    del products[1]["variants"][0]["sku"]
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")

    result = run_seed_command("--path", str(path))

    assert result.returncode == 1
    assert products[1]["slug"] in result.stderr and "sku" in result.stderr
    assert "Traceback" not in result.stderr
    assert await count(session_factory, Product) == 0


async def test_command_reports_database_rejection_without_traceback(session_factory, tmp_path):
    products = raw_products()[:2]
    products[1]["variants"][0]["stock"] = -1
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")

    result = run_seed_command("--path", str(path))

    assert result.returncode == 1
    assert "stock" in result.stderr and "Traceback" not in result.stderr
    assert await count(session_factory, Product) == 0


async def test_reseed_does_not_move_id_sequences_backwards(session_factory):
    """An id that was issued and then deleted must not be handed out again after a reseed:
    other tables (the chatbot's product documents) may still refer to it."""
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    async with session_factory() as s:
        template = await s.get(Product, 1)
        extra = Product(
            category_id=template.category_id,
            brand_id=template.brand_id,
            name="Tạm",
            slug="test-temp",
            type="bike",
            min_price=1,
        )
        s.add(extra)
        await s.flush()
        extra_variant = ProductVariant(product_id=extra.id, sku="test-temp-sku", price=1)
        s.add(extra_variant)
        await s.flush()
        issued = (extra.id, extra_variant.id)
        await s.delete(extra)  # variant goes with it (ON DELETE CASCADE)
        await s.commit()

    await seed_catalog(session_factory, DEFAULT_SEED_PATH)

    async with session_factory() as s:
        again = Product(
            category_id=template.category_id,
            brand_id=template.brand_id,
            name="Mới",
            slug="test-again",
            type="bike",
            min_price=1,
        )
        s.add(again)
        await s.flush()
        new_variant = ProductVariant(product_id=again.id, sku="test-again-sku", price=1)
        s.add(new_variant)
        await s.flush()
        assert again.id > issued[0]
        assert new_variant.id > issued[1]


def renamed_copy(tmp_path, *, category: str | None = None, brand: str | None = None):
    """Seed file where every product of one category/brand carries a new category/brand name."""
    products = raw_products()
    for product in products:
        if category and product["category"]["slug"] == category:
            product["category"]["name"] += " (đổi tên)"
        if brand and product["brand"]["slug"] == brand:
            product["brand"]["name"] += " (đổi tên)"
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")
    return path, products


async def test_renaming_a_category_bumps_only_its_products(session_factory, tmp_path):
    """The chatbot indexes the category name inside each product's text."""
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    before = await updated_at_by_id(session_factory)

    path, products = renamed_copy(tmp_path, category="road")
    await seed_catalog(session_factory, path)

    after = await updated_at_by_id(session_factory)
    in_category = {p["id"] for p in products if p["category"]["slug"] == "road"}
    assert in_category
    for product_id in before:
        if product_id in in_category:
            assert after[product_id] > before[product_id], product_id
        else:
            assert after[product_id] == before[product_id], product_id


async def test_renaming_a_brand_bumps_only_its_products(session_factory, tmp_path):
    await seed_catalog(session_factory, DEFAULT_SEED_PATH)
    before = await updated_at_by_id(session_factory)

    path, products = renamed_copy(tmp_path, brand="aerion")
    await seed_catalog(session_factory, path)

    after = await updated_at_by_id(session_factory)
    of_brand = {p["id"] for p in products if p["brand"]["slug"] == "aerion"}
    assert of_brand
    for product_id in before:
        if product_id in of_brand:
            assert after[product_id] > before[product_id], product_id
        else:
            assert after[product_id] == before[product_id], product_id
