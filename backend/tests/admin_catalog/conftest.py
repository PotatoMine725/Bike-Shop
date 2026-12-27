"""Admin catalog test fixtures. DB, sessions, catalog rows, users and orders come from the cart and
order tests; this file adds an admin account and records the reindex jobs."""

import pytest
from sqlalchemy.dialects.postgresql import insert

from app.main import app
from app.modules.auth.models import Role, UserRole
from app.modules.catalog.models import Brand, Category
from app.modules.chatbot import indexing
from tests.cart.conftest import api as cart_api  # noqa: F401  (fixtures are found by name)
from tests.cart.conftest import queries  # noqa: F401
from tests.orders.conftest import (  # noqa: F401
    auth,
    catalog,
    engine,
    make_user,
    migrated_db,
    payments,
    session_factory,
)


@pytest.fixture
def api(cart_api, session_factory, monkeypatch):  # noqa: F811
    """`require_admin` opens its sessions from `app.state`, which `lifespan` sets in production."""
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    return cart_api


@pytest.fixture(autouse=True)
def reindexed(monkeypatch) -> list[tuple[str, str]]:
    """Reindex jobs sent during the test, instead of a real broker."""
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(
        indexing, "enqueue_reindex", lambda kind, id_: sent.append((kind, str(id_)))
    )
    return sent


async def make_admin(factory) -> str:
    user_id = await make_user(factory)
    async with factory() as s:
        await s.execute(insert(Role).values(name="admin").on_conflict_do_nothing())
        s.add(UserRole(user_id=user_id, role_name="admin"))
        await s.commit()
    return user_id


@pytest.fixture
async def admin(session_factory) -> dict[str, str]:  # noqa: F811
    """Authorization header of an admin."""
    return auth(await make_admin(session_factory))


async def add_category(factory, slug: str, parent_id: int | None = None) -> int:
    async with factory() as s:
        category = Category(slug=slug, name=f"Category {slug}", parent_id=parent_id)
        s.add(category)
        await s.commit()
        return category.id


@pytest.fixture
async def new_product(session_factory) -> dict:  # noqa: F811
    """A valid body for POST /products: a bike in `xe-dap`, with a brand."""
    category_id = await add_category(session_factory, "xe-dap")
    async with session_factory() as s:
        brand = Brand(slug="giant", name="Giant")
        s.add(brand)
        await s.commit()
    return {
        "name": "Xe đạp road A",
        "slug": "xe-dap-road-a",
        "type": "bike",
        "category_id": category_id,
        "brand_id": brand.id,
    }
