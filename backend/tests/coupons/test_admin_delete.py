"""`DELETE /api/admin/coupons/{id}` (AC18, AC21)."""

import asyncio
from datetime import UTC, datetime

import pytest
from sqlalchemy import text

from app.modules.coupons.service import redeem_coupon

from .conftest import (
    add_coupon,
    coupon_rows,
    insert_order,
    make_user,
    used_count,
    wait_until_blocked,
)

URL = "/api/admin/coupons"
IN_USE = {"code": "coupon_in_use", "message": "Mã đã có đơn sử dụng, không xoá được. Hãy tắt mã."}


async def test_delete_unused(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory)

    r = await api.delete(f"{URL}/{coupon_id}", headers=admin)

    assert (r.status_code, r.content) == (204, b"")
    assert (await api.get(f"{URL}/{coupon_id}", headers=admin)).status_code == 404


async def test_delete_used_conflicts(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory, used_count=1)
    before = await coupon_rows(session_factory)

    r = await api.delete(f"{URL}/{coupon_id}", headers=admin)

    assert (r.status_code, r.json()) == (409, IN_USE)
    assert await coupon_rows(session_factory) == before


async def test_delete_referenced_by_cancelled_order_conflicts(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory)
    order_id = await insert_order(
        session_factory, await make_user(session_factory), status="cancelled"
    )
    async with session_factory() as s:
        await s.execute(
            text("UPDATE orders SET coupon_id = :coupon WHERE id = :id"),
            {"coupon": coupon_id, "id": order_id},
        )
        await s.commit()
    before = await coupon_rows(session_factory)

    r = await api.delete(f"{URL}/{coupon_id}", headers=admin)

    assert (r.status_code, r.json()) == (409, IN_USE)
    assert await coupon_rows(session_factory) == before


async def test_delete_waits_for_concurrent_redeem(api, admin, session_factory):
    coupon_id = await add_coupon(session_factory)

    async with session_factory() as order:
        await redeem_coupon(order, code="SALE10", subtotal=100_000, now=datetime.now(UTC))
        waiting = asyncio.create_task(api.delete(f"{URL}/{coupon_id}", headers=admin))
        await wait_until_blocked(session_factory)
        await order.commit()
        r = await asyncio.wait_for(waiting, 30)

    assert (r.status_code, r.json()) == (409, IN_USE)
    assert await used_count(session_factory, coupon_id) == 1


async def test_delete_missing_404(api, admin):
    r = await api.delete(f"{URL}/999", headers=admin)

    assert (r.status_code, r.json()["code"]) == (404, "coupon_not_found")


@pytest.mark.parametrize("bad", [0, 2**63])
async def test_delete_id_out_of_bigint_range_422(api, admin, bad):
    r = await api.delete(f"{URL}/{bad}", headers=admin)

    assert (r.status_code, r.json()["code"]) == (422, "validation_error")
