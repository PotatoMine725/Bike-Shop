"""Coupon test fixtures. DB, sessions, catalog rows, users, orders and the API client come from
the cart and order tests; this file adds coupon rows and an admin."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.main import app
from app.modules.coupons.models import Coupon
from tests.admin_catalog.conftest import admin  # noqa: F401
from tests.cart.conftest import api as cart_api  # noqa: F401
from tests.cart.conftest import session_factory as cart_session_factory  # noqa: F401
from tests.orders.conftest import (  # noqa: F401  (fixtures are found by name)
    auth,
    catalog,
    engine,
    insert_order,
    make_user,
    migrated_db,
    payments,
)


async def _truncate_coupons(factory) -> None:
    async with factory() as s:
        await s.execute(text("TRUNCATE coupons RESTART IDENTITY CASCADE"))
        await s.commit()


@pytest.fixture
async def session_factory(cart_session_factory) -> AsyncIterator[async_sessionmaker[AsyncSession]]:  # noqa: F811
    """The cart tests' committing sessions, with `coupons` emptied too."""
    await _truncate_coupons(cart_session_factory)
    yield cart_session_factory
    await _truncate_coupons(cart_session_factory)


@pytest.fixture
def api(cart_api, session_factory, monkeypatch):  # noqa: F811
    """`require_admin` opens its sessions from `app.state`, which `lifespan` sets in production."""
    monkeypatch.setattr(app.state, "session_factory", session_factory, raising=False)
    return cart_api


def make_coupon(**overrides) -> Coupon:
    """A usable coupon, not saved."""
    fields = {
        "code": "SALE10",
        "type": "percent",
        "value": 10,
        "min_order": 0,
        "max_uses": None,
        "used_count": 0,
        "is_active": True,
        "starts_at": None,
        "expires_at": None,
    }
    return Coupon(**{**fields, **overrides})


async def add_coupon(factory, **overrides) -> int:
    async with factory() as s:
        coupon = make_coupon(**overrides)
        s.add(coupon)
        await s.commit()
        return coupon.id


async def used_count(factory, coupon_id: int) -> int:
    async with factory() as s:
        return await s.scalar(
            text("SELECT used_count FROM coupons WHERE id = :id"), {"id": coupon_id}
        )


async def wait_until_blocked(factory) -> None:
    """Returns once some backend of this DB waits on a lock (fails after 30 s)."""
    async with asyncio.timeout(30):
        while True:
            async with factory() as s:
                waiting = await s.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
                    )
                )
            if waiting:
                return
            await asyncio.sleep(0.05)


async def coupon_rows(factory) -> list:
    """Every coupon row, to check that a request changed nothing."""
    async with factory() as s:
        return (await s.execute(text("SELECT * FROM coupons ORDER BY id"))).all()
