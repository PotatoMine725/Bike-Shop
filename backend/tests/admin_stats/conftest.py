"""Fixtures for `GET /api/admin/stats`. DB, sessions, catalog rows and users come from the order
tests."""

from datetime import datetime

import pytest

from tests.cart.conftest import queries  # noqa: F401
from tests.orders.admin_helpers import make_admin
from tests.orders.conftest import (  # noqa: F401
    api,
    auth,
    catalog,
    engine,
    insert_order,
    make_user,
    migrated_db,
    payments,
    session_factory,
)

URL = "/api/admin/stats"
DAY = {"from": "2026-12-30", "to": "2026-12-30"}
NOON = "2026-12-30T12:00:00+07:00"


@pytest.fixture
async def admin(session_factory) -> dict[str, str]:  # noqa: F811
    return auth(await make_admin(session_factory))


@pytest.fixture
def order(session_factory):  # noqa: F811
    """Inserts an order of a new customer: one customer can only have one unpaid order."""

    async def add(status: str = "paid", at: str = NOON, **kwargs) -> int:
        user_id = await make_user(session_factory)
        created_at = datetime.fromisoformat(at)
        return await insert_order(
            session_factory, user_id, status=status, created_at=created_at, **kwargs
        )

    return add


@pytest.fixture
def stats(api, admin):  # noqa: F811
    async def get(**params) -> dict:
        r = await api.get(URL, params=params or DAY, headers=admin)
        assert r.status_code == 200, r.text
        return r.json()

    return get
