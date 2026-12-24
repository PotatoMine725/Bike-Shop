"""Builders that commit catalog rows through `session_factory` (the service under test opens its
own sessions, so rows must be visible outside any test transaction)."""

from datetime import UTC, datetime, timedelta
from typing import Any

from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant

BASE_TIME = datetime(2026, 12, 1, tzinfo=UTC)


async def add_category(factory, slug: str, name: str | None = None, parent: Category | None = None):
    async with factory() as s:
        cat = Category(slug=slug, name=name or slug, parent_id=parent.id if parent else None)
        s.add(cat)
        await s.commit()
        return cat


async def add_brand(factory, slug: str, name: str | None = None) -> Brand:
    async with factory() as s:
        brand = Brand(slug=slug, name=name or slug.title())
        s.add(brand)
        await s.commit()
        return brand


# (price, stock, size) or (price, stock, size, color)
VariantSpec = tuple[Any, ...]


async def add_product(
    factory,
    slug: str,
    category: Category,
    brand: Brand,
    *,
    name: str | None = None,
    description: str = "",
    active: bool = True,
    variants: list[VariantSpec] | None = None,
    images: list[str] | None = None,
    age_minutes: int = 0,
    specs: dict[str, Any] | None = None,
    avg_rating: float | None = None,
) -> Product:
    """`age_minutes` makes `created_at` older, so `newest` ordering is controllable."""
    variants = [(1_000_000, 5, "M")] if variants is None else variants
    async with factory() as s:
        product = Product(
            slug=slug,
            name=name or slug,
            category_id=category.id,
            brand_id=brand.id,
            type="bike",
            description=description,
            specs=specs or {},
            min_price=min((v[0] for v in variants), default=0),
            avg_rating=avg_rating,
            is_active=active,
            created_at=BASE_TIME - timedelta(minutes=age_minutes),
        )
        s.add(product)
        await s.flush()
        for i, spec in enumerate(variants):
            price, stock, size, *rest = spec
            attributes = {} if size is None else {"size": size}
            if rest:
                attributes["color"] = rest[0]
            s.add(
                ProductVariant(
                    product_id=product.id,
                    sku=f"{slug}-{i}",
                    attributes=attributes,
                    price=price,
                    stock=stock,
                )
            )
        for i, url in enumerate(images or []):
            s.add(ProductImage(product_id=product.id, url=url, sort_order=i))
        await s.commit()
        return product
