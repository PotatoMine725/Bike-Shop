"""SQL of the admin catalog API. Rows are read as columns and written with Core statements, so a
session never answers from a stale ORM object."""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import BigInteger, Row, Select, cast, delete, func, insert, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.cart.models import CartItem
from app.modules.orders.models import OrderItem

from .admin_schemas import AdminImageInput
from .models import Brand, Category, Product, ProductImage, ProductVariant
from .repository import fold


@dataclass(frozen=True)
class AdminProductFilters:
    q: str | None = None
    type: str | None = None
    category_id: int | None = None
    is_active: bool | None = None

    def conditions(self) -> list:
        where = []
        if self.q:
            # strpos, not LIKE: `%` and `_` are ordinary characters here.
            texts = (Product.name, Product.slug)
            where.append(or_(*(func.strpos(fold(t), fold(self.q)) > 0 for t in texts)))
        if self.type:
            where.append(Product.type == self.type)
        if self.category_id is not None:
            where.append(Product.category_id.in_(_subtree_ids(self.category_id)))
        if self.is_active is not None:
            where.append(Product.is_active.is_(self.is_active))
        return where


def _subtree_ids(category_id: int) -> Select:
    """The category and all its descendants. UNION drops repeated rows, so a cycle ends."""
    tree = select(Category.id).where(Category.id == category_id).cte("tree", recursive=True)
    child = aliased(Category)
    tree = tree.union(select(child.id).where(child.parent_id == tree.c.id))
    return select(tree.c.id)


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

    async def list_products(
        self, filters: AdminProductFilters, offset: int, limit: int
    ) -> tuple[list[Row], int]:
        """One page, newest first, and the number of products that match."""
        where = filters.conditions()
        total = await self.session.scalar(select(func.count(Product.id)).where(*where))
        rows = await self.session.execute(
            _summary()
            .where(*where)
            .order_by(Product.created_at.desc(), Product.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(rows.all()), total or 0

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

    async def replace_images(self, product_id: int, images: Sequence[AdminImageInput]) -> None:
        """Deletes the images not listed, updates the listed ids and inserts the new urls;
        `sort_order` is the position in the list."""
        image = ProductImage
        kept = [i.id for i in images if i.id is not None]
        await self.session.execute(
            delete(image).where(image.product_id == product_id, image.id.not_in(kept))
        )
        for position, item in enumerate(images):
            values = {"variant_id": item.variant_id, "sort_order": position}
            if item.id is None:
                stmt = insert(image).values(product_id=product_id, url=item.url, **values)
            else:
                stmt = update(image).where(image.id == item.id).values(**values)
            await self.session.execute(stmt)

    async def list_categories(self) -> list[Row]:
        stmt = select(*Category.__table__.c).order_by(Category.id)
        return list((await self.session.execute(stmt)).all())

    async def lock_product(self, product_id: int) -> Row | None:
        """Locks the row. Always taken before any lock on its variants."""
        P = Product
        stmt = select(P.id, P.category_id, P.brand_id, P.type, P.is_active)
        stmt = stmt.where(P.id == product_id).with_for_update()
        return (await self.session.execute(stmt)).one_or_none()

    async def brand_exists(self, brand_id: int) -> bool:
        stmt = select(Brand.id).where(Brand.id == brand_id)
        return await self.session.scalar(stmt) is not None

    async def has_variants(self, product_id: int) -> bool:
        stmt = select(ProductVariant.id).where(ProductVariant.product_id == product_id).limit(1)
        return await self.session.scalar(stmt) is not None

    async def insert_product(self, values: dict[str, Any]) -> int:
        stmt = insert(Product).values(**values).returning(Product.id)
        return (await self.session.execute(stmt)).scalar_one()

    async def update_product(self, product_id: int, values: dict[str, Any]) -> None:
        await self.session.execute(update(Product).where(Product.id == product_id).values(**values))

    async def lock_variants(self, product_id: int) -> list[int]:
        """Locks every variant of the product, in the order carts and orders lock them. Waits for
        cart and order lines being inserted (their foreign key holds the variant)."""
        V = ProductVariant
        stmt = select(V.id).where(V.product_id == product_id).order_by(V.id).with_for_update()
        return list(await self.session.scalars(stmt))

    async def usage(self, variant_ids: Sequence[int]) -> tuple[int, int]:
        """Number of carts and of orders (any status) holding one of these variants."""
        carts = select(func.count(CartItem.cart_id.distinct())).where(
            CartItem.variant_id.in_(variant_ids)
        )
        orders = select(func.count(OrderItem.order_id.distinct())).where(
            OrderItem.variant_id.in_(variant_ids)
        )
        row = await self.session.execute(select(carts.scalar_subquery(), orders.scalar_subquery()))
        return tuple(row.one())

    async def delete_product(self, product_id: int) -> None:
        """Its variants and images go with it (ON DELETE CASCADE)."""
        await self.session.execute(delete(Product).where(Product.id == product_id))

    async def get_variant(self, variant_id: int) -> Row | None:
        V = ProductVariant
        stmt = select(*V.__table__.c).where(V.id == variant_id)
        return (await self.session.execute(stmt)).one_or_none()

    async def lock_variant(self, variant_id: int) -> Row | None:
        """Locks the row and returns its current values. Lock the product first."""
        V = ProductVariant
        stmt = select(*V.__table__.c).where(V.id == variant_id).with_for_update()
        return (await self.session.execute(stmt)).one_or_none()

    async def insert_variant(self, values: dict[str, Any]) -> int:
        stmt = insert(ProductVariant).values(**values).returning(ProductVariant.id)
        return (await self.session.execute(stmt)).scalar_one()

    async def update_variant(self, variant_id: int, values: dict[str, Any]) -> None:
        await self.session.execute(
            update(ProductVariant).where(ProductVariant.id == variant_id).values(**values)
        )

    async def delete_variant(self, variant_id: int) -> None:
        """Its images stay, as images of the product (ON DELETE SET NULL)."""
        await self.session.execute(delete(ProductVariant).where(ProductVariant.id == variant_id))

    async def sync_min_price(self, product_id: int) -> None:
        """Copies the lowest variant price (0 without variants) to the product, under its lock.
        Writes only a new value: every UPDATE moves `updated_at`, which makes the chatbot index
        the product again."""
        lowest = (
            select(func.coalesce(func.min(ProductVariant.price), 0))
            .where(ProductVariant.product_id == product_id)
            .scalar_subquery()
        )
        await self.session.execute(
            update(Product)
            .where(Product.id == product_id, Product.min_price != lowest)
            .values(min_price=lowest)
        )
