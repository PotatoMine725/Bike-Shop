"""Holding and returning coupon uses, the contract for checkout and cancel. Neither function
commits: the caller's transaction decides."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.modules.chatbot.errors import ApiError
from app.modules.coupons.repository import CouponRepository
from app.modules.coupons.service import redeem_coupon, release_coupon

from .conftest import add_coupon, used_count, wait_until_blocked

NOW = datetime(2026, 12, 25, 12, tzinfo=UTC)


async def _redeem(session, code: str = "SALE10"):
    return await redeem_coupon(session, code=code, subtotal=100_000, now=NOW)


async def test_redeem_counts_one_use(session_factory):
    coupon_id = await add_coupon(session_factory)

    async with session_factory() as s:
        applied = await _redeem(s, " sale10 ")
        await s.commit()

    assert (applied.coupon_id, applied.code, applied.discount) == (coupon_id, "SALE10", 10_000)
    assert await used_count(session_factory, coupon_id) == 1


async def test_redeem_rolls_back_with_caller(session_factory):
    coupon_id = await add_coupon(session_factory)

    async with session_factory() as s:
        await _redeem(s)
        await s.rollback()

    assert await used_count(session_factory, coupon_id) == 0


async def test_redeem_rejects_unusable_coupon(session_factory):
    coupon_id = await add_coupon(session_factory, expires_at=NOW - timedelta(days=1))

    async with session_factory() as s:
        with pytest.raises(ApiError) as e:
            await _redeem(s)
        await s.commit()

    assert (e.value.status, e.value.code) == (400, "coupon_expired")
    assert await used_count(session_factory, coupon_id) == 0


async def test_redeem_sees_changes_made_after_the_session_loaded_the_coupon(session_factory):
    await add_coupon(session_factory)

    async with session_factory() as s:
        loaded = await CouponRepository(s).get_by_code("SALE10")  # stays in the session
        async with session_factory() as admin:
            await admin.execute(text("UPDATE coupons SET is_active = false"))
            await admin.commit()
        with pytest.raises(ApiError) as e:
            await _redeem(s)

    assert e.value.code == "coupon_not_found"
    assert loaded.is_active is False


async def test_last_use_goes_to_one_of_two_concurrent_orders(session_factory):
    coupon_id = await add_coupon(session_factory, code="LAST1", max_uses=1)

    async with session_factory() as first, session_factory() as second:
        await _redeem(first, "LAST1")
        waiting = asyncio.create_task(_redeem(second, "LAST1"))
        await wait_until_blocked(session_factory)
        await first.commit()
        with pytest.raises(ApiError) as e:
            await asyncio.wait_for(waiting, 30)

    assert (e.value.status, e.value.code) == (409, "coupon_exhausted")
    assert await used_count(session_factory, coupon_id) == 1


async def test_waiting_order_gets_the_use_if_the_first_rolls_back(session_factory):
    coupon_id = await add_coupon(session_factory, code="LAST1", max_uses=1)

    async with session_factory() as first, session_factory() as second:
        await _redeem(first, "LAST1")
        waiting = asyncio.create_task(_redeem(second, "LAST1"))
        await wait_until_blocked(session_factory)
        await first.rollback()
        await asyncio.wait_for(waiting, 30)
        await second.commit()

    assert await used_count(session_factory, coupon_id) == 1


async def test_unlimited_coupon_counts_every_use(session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=None)

    async def order() -> None:
        async with session_factory() as s:
            await _redeem(s)
            await s.commit()

    await asyncio.wait_for(asyncio.gather(*(order() for _ in range(5))), 30)

    assert await used_count(session_factory, coupon_id) == 5


async def test_release_reopens_coupon(session_factory):
    coupon_id = await add_coupon(session_factory, max_uses=1, used_count=1)

    async with session_factory() as s:
        await release_coupon(s, coupon_id)
        await s.commit()
    async with session_factory() as s:
        await _redeem(s)
        await s.commit()

    assert await used_count(session_factory, coupon_id) == 1


async def test_release_rolls_back_with_caller(session_factory):
    coupon_id = await add_coupon(session_factory, used_count=1)

    async with session_factory() as s:
        await release_coupon(s, coupon_id)
        await s.rollback()

    assert await used_count(session_factory, coupon_id) == 1


async def test_release_never_goes_negative(session_factory):
    coupon_id = await add_coupon(session_factory)

    async with session_factory() as s:
        await release_coupon(s, coupon_id)
        await s.commit()

    assert await used_count(session_factory, coupon_id) == 0
