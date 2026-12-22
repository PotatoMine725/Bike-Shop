"""Cart test fixtures: a migrated DB, committing sessions, catalog rows, users and an API client
that goes through the real `get_current_user`."""

import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass

import httpx
import pytest
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.security import create_access_token
from app.db.session import get_session
from app.main import app
from app.modules.auth.models import User
from app.modules.catalog.models import Brand, Category, Product, ProductImage, ProductVariant
from tests.catalog.conftest import alembic

CART_TABLES = ("carts", "cart_items")
# TRUNCATE ... CASCADE also empties carts and cart_items (they reference these tables).
TRUNCATED = (
    "cart_items",
    "carts",
    "invalidated_token",
    "users",
    "product_images",
    "product_variants",
    "products",
    "brands",
    "categories",
)


@pytest.fixture(scope="session")
def migrated_db() -> None:
    alembic("upgrade", "head")


@pytest.fixture
async def engine(migrated_db):
    eng = create_async_engine(get_settings().database_url, poolclass=NullPool)
    yield eng
    await eng.dispose()


async def _truncate(factory) -> None:
    async with factory() as s:
        await s.execute(text(f"TRUNCATE {', '.join(TRUNCATED)} RESTART IDENTITY CASCADE"))
        await s.commit()


@pytest.fixture
async def session_factory(engine) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    """Real committing sessions (NullPool: one connection each). Tables are emptied before and
    after each test."""
    factory = async_sessionmaker(engine, expire_on_commit=False)
    await _truncate(factory)
    yield factory
    await _truncate(factory)


@dataclass
class Catalog:
    """Inserts catalog rows straight into the DB."""

    factory: async_sessionmaker[AsyncSession]
    _n: int = 0

    async def product(self, *, is_active: bool = True) -> int:
        self._n += 1
        n = self._n
        async with self.factory() as s:
            cat = Category(name=f"Cat {n}", slug=f"test-cat-{n}")
            br = Brand(name=f"Brand {n}", slug=f"test-brand-{n}")
            s.add_all([cat, br])
            await s.flush()
            p = Product(
                category_id=cat.id,
                brand_id=br.id,
                name=f"Product {n}",
                slug=f"test-product-{n}",
                type="bike",
                min_price=0,
                is_active=is_active,
            )
            s.add(p)
            await s.commit()
            return p.id

    async def variant(
        self,
        *,
        product_id: int | None = None,
        price: int = 1_000_000,
        stock: int = 10,
        is_active: bool = True,
        attributes: dict | None = None,
        compare_at_price: int | None = None,
    ) -> int:
        if product_id is None:
            product_id = await self.product(is_active=is_active)
        self._n += 1
        async with self.factory() as s:
            v = ProductVariant(
                product_id=product_id,
                sku=f"TEST-SKU-{self._n}",
                attributes=attributes if attributes is not None else {"size": "M"},
                price=price,
                compare_at_price=compare_at_price,
                stock=stock,
            )
            s.add(v)
            await s.commit()
            return v.id

    async def image(
        self, product_id: int, url: str, *, variant_id: int | None = None, sort_order: int = 0
    ) -> int:
        async with self.factory() as s:
            img = ProductImage(
                product_id=product_id, variant_id=variant_id, url=url, sort_order=sort_order
            )
            s.add(img)
            await s.commit()
            return img.id

    async def set_variant(self, variant_id: int, **values) -> None:
        sets = ", ".join(f"{k} = :{k}" for k in values)
        async with self.factory() as s:
            await s.execute(
                text(f"UPDATE product_variants SET {sets} WHERE id = :id"),
                {**values, "id": variant_id},
            )
            await s.commit()

    async def hide_product_of(self, variant_id: int) -> None:
        async with self.factory() as s:
            await s.execute(
                text(
                    "UPDATE products SET is_active = false WHERE id = "
                    "(SELECT product_id FROM product_variants WHERE id = :id)"
                ),
                {"id": variant_id},
            )
            await s.commit()

    async def stock(self, variant_id: int) -> int:
        async with self.factory() as s:
            return await s.scalar(
                text("SELECT stock FROM product_variants WHERE id = :id"), {"id": variant_id}
            )


@pytest.fixture
def catalog(session_factory) -> Catalog:
    return Catalog(session_factory)


async def make_user(factory, username: str | None = None) -> str:
    async with factory() as s:
        user = User(id=str(uuid.uuid4()), username=username or f"u-{uuid.uuid4().hex[:8]}")
        s.add(user)
        await s.commit()
        return user.id


def auth(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id, 'tester')}"}


@dataclass
class QueryCounter:
    count: int = 0


@pytest.fixture
async def queries(engine) -> AsyncIterator[QueryCounter]:
    counter = QueryCounter()

    def on_execute(*_args) -> None:
        counter.count += 1

    event.listen(engine.sync_engine, "before_cursor_execute", on_execute)
    yield counter
    event.remove(engine.sync_engine, "before_cursor_execute", on_execute)


@pytest.fixture
async def api(session_factory) -> AsyncIterator[httpx.AsyncClient]:
    """Client on the real app; each request gets its own committing session."""

    async def override_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_session, None)


async def cart_rows(factory) -> list[tuple]:
    """(user_id, variant_id, quantity) of every cart line, plus carts with no line."""
    async with factory() as s:
        rows = await s.execute(
            text(
                "SELECT c.user_id, i.variant_id, i.quantity FROM carts c "
                "LEFT JOIN cart_items i ON i.cart_id = c.id ORDER BY c.id, i.id"
            )
        )
        return [tuple(r) for r in rows]


async def put_line(factory, user_id: str, variant_id: int, quantity: int) -> int:
    """Insert a cart line straight into the DB (creating the cart if needed); returns its id."""
    async with factory() as s:
        cart_id = await s.scalar(
            text(
                "INSERT INTO carts (user_id) VALUES (:u) "
                "ON CONFLICT (user_id) DO UPDATE SET updated_at = now() RETURNING id"
            ),
            {"u": user_id},
        )
        item_id = await s.scalar(
            text(
                "INSERT INTO cart_items (cart_id, variant_id, quantity) "
                "VALUES (:c, :v, :q) RETURNING id"
            ),
            {"c": cart_id, "v": variant_id, "q": quantity},
        )
        await s.commit()
        return item_id
