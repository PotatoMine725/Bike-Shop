"""All catalog SQL. Price and stock are always derived from variants (`variant_summary`), never
from `products.min_price`, so a size filter and the unfiltered view use one code path."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .models import Brand, Category, Product, ProductImage, ProductVariant
from .schemas import ProductSort


@dataclass(frozen=True)
class ProductFilters:
    q: str | None = None
    category: str | None = None
    brand: str | None = None
    min_price: int | None = None
    max_price: int | None = None
    frame_size: str | None = None
    sort: ProductSort = ProductSort.newest
    page: int = 1
    page_size: int = 20


def _fold(expr):
    """Same folding as the chatbot's `fold()`: case and accents ignored."""
    return func.lower(func.immutable_unaccent(expr))


def variant_summary(f: ProductFilters):
    """One row per product: lowest price and stock flag over the variants that count (only the
    variants of `frame_size` when it is given)."""
    V = ProductVariant
    stmt = select(
        V.product_id,
        func.min(V.price).label("min_price"),
        func.bool_or(V.stock > 0).label("in_stock"),
    ).group_by(V.product_id)
    if f.frame_size:
        stmt = stmt.where(_fold(V.attributes["size"].astext) == _fold(f.frame_size))
    return stmt.subquery("va")


def _category_subtree(slug: str):
    """Ids of the category with `slug` and all its descendants."""
    root = aliased(Category)
    tree = select(root.id).where(root.slug == slug).cte("tree", recursive=True)
    child = aliased(Category)
    tree = tree.union_all(select(child.id).where(child.parent_id == tree.c.id))
    return select(tree.c.id)


def _apply_filters(stmt, f: ProductFilters, va):
    stmt = stmt.join(va, va.c.product_id == Product.id).where(Product.is_active)
    if f.category:
        stmt = stmt.where(Product.category_id.in_(_category_subtree(f.category)))
    if f.brand:
        stmt = stmt.where(Product.brand_id.in_(select(Brand.id).where(Brand.slug == f.brand)))
    if f.q:
        # Unaccented full-text match on name + description (`search_vector` comes from #26).
        tsquery = func.websearch_to_tsquery(
            literal_column("'simple'::regconfig"), func.immutable_unaccent(func.lower(f.q))
        )
        stmt = stmt.where(Product.search_vector.op("@@")(tsquery))
    if f.min_price is not None:
        stmt = stmt.where(va.c.min_price >= f.min_price)
    if f.max_price is not None:
        stmt = stmt.where(va.c.min_price <= f.max_price)
    return stmt


def _order_by(sort: ProductSort, va):
    """`id` is always the last key so pages never repeat or skip a product."""
    if sort is ProductSort.price_asc:
        return (va.c.min_price.asc(), Product.id.asc())
    if sort is ProductSort.price_desc:
        return (va.c.min_price.desc(), Product.id.asc())
    return (Product.created_at.desc(), Product.id.desc())


def _first_image():
    return (
        select(ProductImage.url)
        .where(ProductImage.product_id == Product.id)
        .order_by(ProductImage.sort_order, ProductImage.id)
        .limit(1)
        .scalar_subquery()
    )


async def list_products(session: AsyncSession, f: ProductFilters, va) -> list:
    stmt = select(
        Product.id,
        Product.slug,
        Product.name,
        Brand.name.label("brand"),
        Brand.slug.label("brand_slug"),
        Category.name.label("category"),
        Category.slug.label("category_slug"),
        va.c.min_price,
        va.c.in_stock,
        _first_image().label("image_url"),
    )
    stmt = _apply_filters(stmt, f, va)
    stmt = (
        stmt.join(Brand, Brand.id == Product.brand_id)
        .join(Category, Category.id == Product.category_id)
        .order_by(*_order_by(f.sort, va))
        .limit(f.page_size)
        .offset((f.page - 1) * f.page_size)
    )
    return list((await session.execute(stmt)).all())


async def count_products(session: AsyncSession, f: ProductFilters, va) -> int:
    stmt = _apply_filters(select(func.count()).select_from(Product), f, va)
    return (await session.execute(stmt)).scalar_one()


@dataclass(frozen=True)
class DetailRows:
    product: Product
    brand: str
    brand_slug: str
    category: str
    category_slug: str
    variants: list[ProductVariant]
    images: list[ProductImage]


async def get_detail(
    session: AsyncSession, *, slug: str | None = None, product_id: int | None = None
) -> DetailRows | None:
    """Active product with its variants and images: 3 queries however many variants it has."""
    stmt = (
        select(Product, Brand.name, Brand.slug, Category.name, Category.slug)
        .join(Brand, Brand.id == Product.brand_id)
        .join(Category, Category.id == Product.category_id)
        .where(Product.is_active)
    )
    stmt = (
        stmt.where(Product.slug == slug)
        if slug is not None
        else stmt.where(Product.id == product_id)
    )
    row = (await session.execute(stmt)).first()
    if row is None:
        return None
    product = row[0]
    variants = (
        await session.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id == product.id)
            .order_by(ProductVariant.id)
        )
    ).all()
    images = (
        await session.scalars(
            select(ProductImage)
            .where(ProductImage.product_id == product.id)
            .order_by(ProductImage.sort_order, ProductImage.id)
        )
    ).all()
    return DetailRows(product, row[1], row[2], row[3], row[4], list(variants), list(images))


async def list_categories(session: AsyncSession) -> list[Category]:
    return list((await session.scalars(select(Category).order_by(Category.id))).all())


async def list_brands(session: AsyncSession) -> list[Brand]:
    return list((await session.scalars(select(Brand).order_by(Brand.name, Brand.id))).all())


# --- chatbot indexing (`ProductIndexSource`): content only, never price or stock -----------


async def get_index_row(session: AsyncSession, product_id: int):
    """Active product with its category and brand names, or None."""
    stmt = (
        select(
            Product.id,
            Product.name,
            Product.type,
            Product.specs,
            Product.description,
            Category.name.label("category_name"),
            Category.slug.label("category_slug"),
            Brand.name.label("brand_name"),
            Brand.slug.label("brand_slug"),
        )
        .join(Brand, Brand.id == Product.brand_id)
        .join(Category, Category.id == Product.category_id)
        .where(Product.id == product_id, Product.is_active)
    )
    return (await session.execute(stmt)).first()


async def list_active_product_ids(session: AsyncSession) -> list[int]:
    return list(
        await session.scalars(select(Product.id).where(Product.is_active).order_by(Product.id))
    )


async def list_product_changes(
    session: AsyncSession, since: datetime | None
) -> list[tuple[int, datetime]]:
    """(id, updated_at) of every product, hidden ones included, changed after `since`."""
    stmt = select(Product.id, Product.updated_at).order_by(Product.id)
    if since is not None:
        stmt = stmt.where(Product.updated_at > since)
    return [(row.id, row.updated_at) for row in await session.execute(stmt)]
