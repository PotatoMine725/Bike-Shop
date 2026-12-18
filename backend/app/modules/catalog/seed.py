"""Load `seed/catalog.json` into the catalog tables.

`load_catalog` parses and validates the file (pure Python). `seed_catalog` writes it to the
database in a single transaction.
"""

import argparse
import asyncio
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sqlalchemy import func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

from .models import Brand, Category, Product, ProductImage, ProductVariant

DEFAULT_SEED_PATH = Path(__file__).resolve().parents[3] / "seed" / "catalog.json"

# The seed file only has flat leaf categories; design.md draws a tree. Leaves not listed here are
# created as roots. Leaf slugs stay as they are because the chatbot's `search_products` uses them.
PARENT_CATEGORIES: dict[str, str] = {
    "road": "xe-dap",
    "mtb": "xe-dap",
    "touring": "xe-dap",
    "hybrid": "xe-dap",
    "kids": "xe-dap",
    "helmet": "phu-kien",
    "light": "phu-kien",
    "lock": "phu-kien",
    "pump": "phu-kien",
}
PARENT_NAMES: dict[str, str] = {"xe-dap": "Xe đạp", "phu-kien": "Phụ kiện"}


class SeedError(Exception):
    """The seed file is unusable; nothing has been written."""


@dataclass(frozen=True)
class CategorySeed:
    slug: str
    name: str
    parent_slug: str | None


@dataclass(frozen=True)
class BrandSeed:
    slug: str
    name: str


@dataclass(frozen=True)
class VariantSeed:
    id: int
    sku: str
    attributes: dict[str, Any]
    price: int
    compare_at_price: int | None
    stock: int
    weight_g: int | None


@dataclass(frozen=True)
class ProductSeed:
    id: int
    slug: str
    name: str
    type: str
    description: str
    specs: dict[str, Any]
    is_active: bool
    category_slug: str
    brand_slug: str
    min_price: int
    variants: tuple[VariantSeed, ...]
    images: tuple[str, ...]


@dataclass(frozen=True)
class CatalogSeed:
    categories: tuple[CategorySeed, ...]  # parents before their leaves
    brands: tuple[BrandSeed, ...]
    products: tuple[ProductSeed, ...]


def load_catalog(path: Path = DEFAULT_SEED_PATH) -> CatalogSeed:
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
    except OSError as exc:
        raise SeedError(f"Cannot read seed file {path}: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise SeedError(f"Seed file {path} is not valid JSON: {exc}") from exc
    if not isinstance(raw, list):
        raise SeedError(f"Seed file {path} must contain a list of products")
    if not raw:
        raise SeedError(f"Seed file {path} has no products")

    leaves: dict[str, CategorySeed] = {}
    brands: dict[str, BrandSeed] = {}
    products: list[ProductSeed] = []
    seen_skus: dict[str, str] = {}  # sku -> slug of the product that owns it

    for index, item in enumerate(raw):
        label = _label(item, index)
        slug = _require(item, "slug", label)
        category = _require(item, "category", label)
        brand = _require(item, "brand", label)
        category_slug = _require(category, "slug", f"{label} category")
        brand_slug = _require(brand, "slug", f"{label} brand")
        parent = PARENT_CATEGORIES.get(category_slug)
        leaves.setdefault(
            category_slug,
            CategorySeed(category_slug, _require(category, "name", f"{label} category"), parent),
        )
        brands.setdefault(brand_slug, BrandSeed(brand_slug, _require(brand, "name", label)))

        variants = _variants(_require(item, "variants", label), label, seen_skus, slug)
        if not variants:
            raise SeedError(f"{label}: has no variants, cannot compute min_price")
        products.append(
            ProductSeed(
                id=_require(item, "id", label),
                slug=slug,
                name=_require(item, "name", label),
                type=_require(item, "type", label),
                description=item.get("description", ""),
                specs=item.get("specs", {}),
                is_active=item.get("is_active", True),
                category_slug=category_slug,
                brand_slug=brand_slug,
                min_price=min(v.price for v in variants),
                variants=variants,
                images=tuple(item.get("images", [])),
            )
        )

    return CatalogSeed(
        categories=_with_parents(leaves),
        brands=tuple(brands.values()),
        products=tuple(products),
    )


def _label(item: Any, index: int) -> str:
    """How to name a product in error messages, even when its own fields are missing."""
    if isinstance(item, dict):
        for key in ("slug", "id"):
            if key in item:
                return f"product {item[key]!r}"
    return f"product #{index} in file"


def _require(source: Any, key: str, where: str) -> Any:
    if not isinstance(source, dict) or source.get(key) is None:
        raise SeedError(f"{where}: missing required field {key!r}")
    return source[key]


def _variants(
    raw: Any, label: str, seen_skus: dict[str, str], product_slug: str
) -> tuple[VariantSeed, ...]:
    if not isinstance(raw, list):
        raise SeedError(f"{label}: 'variants' must be a list")
    out = []
    for position, v in enumerate(raw):
        where = f"{label} variant #{position}"
        sku = _require(v, "sku", where)
        if sku in seen_skus:
            raise SeedError(f"{where}: duplicate sku {sku!r} (also used by {seen_skus[sku]!r})")
        seen_skus[sku] = product_slug
        out.append(
            VariantSeed(
                id=_require(v, "id", where),
                sku=sku,
                attributes=v.get("attributes", {}),
                price=_require(v, "price", where),
                compare_at_price=v.get("compare_at_price"),
                stock=v.get("stock", 0),
                weight_g=v.get("weight_g"),
            )
        )
    return tuple(out)


def _with_parents(leaves: dict[str, CategorySeed]) -> tuple[CategorySeed, ...]:
    """Prepend the parent categories that at least one leaf points to."""
    parent_slugs = list(dict.fromkeys(c.parent_slug for c in leaves.values() if c.parent_slug))
    parents = [CategorySeed(slug, PARENT_NAMES[slug], None) for slug in parent_slugs]
    return (*parents, *leaves.values())


async def seed_catalog(
    session_factory: async_sessionmaker[AsyncSession], path: Path = DEFAULT_SEED_PATH
) -> dict[str, int]:
    """Upsert the seed file into the database and return the row count of each table.

    The file is validated before any write; all writes share one transaction.
    """
    data = load_catalog(path)
    async with session_factory() as session, session.begin():
        await _require_tables(session)
        category_ids, renamed_categories = await _upsert_categories(session, data.categories)
        brand_ids, renamed_brands = await _upsert_brands(session, data.brands)
        await _upsert_products(session, data.products, category_ids, brand_ids)
        await _touch_products(session, renamed_categories, renamed_brands)
        await _reset_id_sequences(session)
        return {
            table.__tablename__: await session.scalar(select(func.count()).select_from(table))
            for table in (Category, Brand, Product, ProductVariant, ProductImage)
        }


async def _require_tables(session: AsyncSession) -> None:
    for table in (Category, Brand, Product, ProductVariant, ProductImage):
        name = table.__tablename__
        if await session.scalar(text("SELECT to_regclass(:name)"), {"name": name}) is None:
            raise SeedError(f"Table {name!r} does not exist: run `alembic upgrade head` first")


async def _upsert_categories(session: AsyncSession, categories) -> tuple[dict[str, int], set[int]]:
    """Upsert by slug; also return the ids of categories whose name changed."""
    known = {
        slug: name for slug, name in await session.execute(select(Category.slug, Category.name))
    }
    ids: dict[str, int] = {}
    renamed: set[int] = set()
    for category in categories:  # parents come first, so their ids are known
        stmt = insert(Category).values(
            slug=category.slug,
            name=category.name,
            parent_id=ids.get(category.parent_slug) if category.parent_slug else None,
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["slug"],
            set_={"name": stmt.excluded.name, "parent_id": stmt.excluded.parent_id},
        ).returning(Category.id)
        ids[category.slug] = await session.scalar(stmt)
        if category.slug in known and known[category.slug] != category.name:
            renamed.add(ids[category.slug])
    return ids, renamed


async def _upsert_brands(session: AsyncSession, brands) -> tuple[dict[str, int], set[int]]:
    """Upsert by slug; also return the ids of brands whose name changed."""
    known = {slug: name for slug, name in await session.execute(select(Brand.slug, Brand.name))}
    ids: dict[str, int] = {}
    renamed: set[int] = set()
    for brand in brands:
        stmt = insert(Brand).values(slug=brand.slug, name=brand.name)
        stmt = stmt.on_conflict_do_update(
            index_elements=["slug"], set_={"name": stmt.excluded.name}
        ).returning(Brand.id)
        ids[brand.slug] = await session.scalar(stmt)
        if brand.slug in known and known[brand.slug] != brand.name:
            renamed.add(ids[brand.slug])
    return ids, renamed


async def _touch_products(
    session: AsyncSession, renamed_categories: set[int], renamed_brands: set[int]
) -> None:
    """The chatbot indexes the category and brand names inside each product's text and finds
    changes through `products.updated_at`, so a rename must move it for the products affected."""
    if not (renamed_categories or renamed_brands):
        return
    await session.execute(
        Product.__table__.update()
        .where(
            or_(
                Product.category_id.in_(renamed_categories),
                Product.brand_id.in_(renamed_brands),
            )
        )
        .values(updated_at=func.clock_timestamp())
    )


async def _upsert_products(
    session: AsyncSession, products, category_ids: dict[str, int], brand_ids: dict[str, int]
) -> None:
    product_rows = [
        {
            "id": p.id,
            "category_id": category_ids[p.category_slug],
            "brand_id": brand_ids[p.brand_slug],
            "name": p.name,
            "slug": p.slug,
            "type": p.type,
            "description": p.description,
            "specs": p.specs,
            "min_price": p.min_price,
            "is_active": p.is_active,
        }
        for p in products
    ]
    stmt = insert(Product).values(product_rows)
    changing = [c for c in product_rows[0] if c not in ("id", "slug")]
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["slug"],
            set_={c: stmt.excluded[c] for c in changing},
            # An UPDATE moves updated_at (trigger), and the chatbot reindexes products by it:
            # skip rows that already hold the same values.
            where=or_(
                *(Product.__table__.c[c].is_distinct_from(stmt.excluded[c]) for c in changing)
            ),
        )
    )

    variant_rows = [
        {
            "id": v.id,
            "product_id": p.id,
            "sku": v.sku,
            "attributes": v.attributes,
            "price": v.price,
            "compare_at_price": v.compare_at_price,
            "stock": v.stock,
            "weight_g": v.weight_g,
        }
        for p in products
        for v in p.variants
    ]
    stmt = insert(ProductVariant).values(variant_rows)
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["sku"],
            set_={c: stmt.excluded[c] for c in variant_rows[0] if c not in ("id", "sku")},
        )
    )

    # Images have no natural key: replace the whole set of each seeded product.
    await session.execute(
        ProductImage.__table__.delete().where(ProductImage.product_id.in_([p.id for p in products]))
    )
    image_rows = [
        {"product_id": p.id, "url": url, "sort_order": order}
        for p in products
        for order, url in enumerate(p.images)
    ]
    if image_rows:
        await session.execute(insert(ProductImage).values(image_rows))


async def _reset_id_sequences(session: AsyncSession) -> None:
    """Rows were inserted with explicit ids, so move the sequences past them.

    A sequence is never moved backwards: an id that was issued and then deleted must not be
    handed out again, because other tables (e.g. chatbot product documents) may still refer to it.
    """
    for table in ("products", "product_variants"):  # constants, never user input
        await session.execute(
            text(
                f"SELECT setval(seq, GREATEST((SELECT max(id) FROM {table}), "
                f"pg_sequence_last_value(seq))) "
                f"FROM (SELECT pg_get_serial_sequence('{table}', 'id')::regclass AS seq) AS q"
            )
        )


async def _run(path: Path) -> dict[str, int]:
    engine = create_async_engine(get_settings().database_url, poolclass=NullPool)
    try:
        return await seed_catalog(async_sessionmaker(engine, expire_on_commit=False), path)
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="python -m app.modules.catalog.seed", description="Load seed/catalog.json."
    )
    parser.add_argument("--path", type=Path, default=DEFAULT_SEED_PATH, help="seed file to load")
    args = parser.parse_args()
    try:
        counts = asyncio.run(_run(args.path))
    except SeedError as exc:
        sys.exit(f"Seed failed: {exc}")
    except DBAPIError as exc:  # e.g. a CHECK violation; the transaction was rolled back
        sys.exit(f"Seed failed, nothing was written: {exc.orig}")
    for table, total in counts.items():
        print(f"{table}: {total}")


if __name__ == "__main__":
    main()
