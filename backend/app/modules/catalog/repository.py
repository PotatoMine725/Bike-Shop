"""All catalog SQL. Price and stock are always derived from variants (`variant_summary`), never
from `products.min_price`, so a size filter and the unfiltered view use one code path."""

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Brand, Category, Product, ProductImage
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


def _first_image():
    return (
        select(ProductImage.url)
        .where(ProductImage.product_id == Product.id)
        .order_by(ProductImage.sort_order, ProductImage.id)
        .limit(1)
        .scalar_subquery()
    )


async def list_products(session: AsyncSession, f: ProductFilters, variants) -> list:
    stmt = (
        select(
            Product.id,
            Product.slug,
            Product.name,
            Brand.name.label("brand"),
            Brand.slug.label("brand_slug"),
            Category.name.label("category"),
            Category.slug.label("category_slug"),
            variants.c.min_price,
            variants.c.in_stock,
            _first_image().label("image_url"),
        )
        .join(variants, variants.c.product_id == Product.id)
        .join(Brand, Brand.id == Product.brand_id)
        .join(Category, Category.id == Product.category_id)
        .where(Product.is_active)
        .order_by(Product.created_at.desc(), Product.id.desc())
        .limit(f.page_size)
        .offset((f.page - 1) * f.page_size)
    )
    return list((await session.execute(stmt)).all())


async def count_products(session: AsyncSession, f: ProductFilters, variants) -> int:
    stmt = (
        select(func.count())
        .select_from(Product)
        .join(variants, variants.c.product_id == Product.id)
        .where(Product.is_active)
    )
    return (await session.execute(stmt)).scalar_one()


def variant_summary(f: ProductFilters):
    """One row per product: lowest price and stock flag over the variants that count."""
    from .models import ProductVariant as V

    return (
        select(
            V.product_id,
            func.min(V.price).label("min_price"),
            func.bool_or(V.stock > 0).label("in_stock"),
        )
        .group_by(V.product_id)
        .subquery("va")
    )
