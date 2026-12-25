"""SQL of the admin catalog API. Rows are read as columns and written with Core statements, so a
session never answers from a stale ORM object."""

from sqlalchemy import BigInteger, Row, Select, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Brand, Category, Product, ProductImage, ProductVariant


def _summary(*extra) -> Select:
    """Product columns with price and stock computed from the variants (0 without variants)."""
    V = ProductVariant
    totals = (
        select(
            V.product_id,
            func.min(V.price).label("min_price"),
            cast(func.sum(V.stock), BigInteger).label("stock"),
        )
        .group_by(V.product_id)
        .subquery("totals")
    )
    return (
        select(
            Product.id,
            Product.name,
            Product.slug,
            Product.type,
            Product.category_id,
            Category.name.label("category_name"),
            Product.brand_id,
            Brand.name.label("brand_name"),
            func.coalesce(totals.c.min_price, 0).label("min_price"),
            func.coalesce(totals.c.stock, 0).label("stock"),
            Product.is_active,
            Product.created_at,
            Product.updated_at,
            *extra,
        )
        .join(Category, Category.id == Product.category_id)
        .join(Brand, Brand.id == Product.brand_id)
        .outerjoin(totals, totals.c.product_id == Product.id)
    )


class AdminCatalogRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_product(self, product_id: int) -> Row | None:
        stmt = _summary(Product.description, Product.specs).where(Product.id == product_id)
        return (await self.session.execute(stmt)).one_or_none()

    async def list_variants(self, product_id: int) -> list[Row]:
        V = ProductVariant
        stmt = select(*V.__table__.c).where(V.product_id == product_id).order_by(V.id)
        return list((await self.session.execute(stmt)).all())

    async def list_images(self, product_id: int) -> list[Row]:
        image = ProductImage
        stmt = (
            select(*image.__table__.c)
            .where(image.product_id == product_id)
            .order_by(image.sort_order, image.id)
        )
        return list((await self.session.execute(stmt)).all())

    async def list_categories(self) -> list[Row]:
        stmt = select(*Category.__table__.c).order_by(Category.id)
        return list((await self.session.execute(stmt)).all())
