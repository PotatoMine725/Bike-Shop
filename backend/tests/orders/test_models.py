"""AC2: the DB itself rejects inconsistent orders."""

import pytest
from sqlalchemy.exc import IntegrityError

from .conftest import insert_order, make_user


async def test_total_must_match(session_factory):
    user_id = await make_user(session_factory)
    with pytest.raises(IntegrityError, match="ck_orders_total_matches"):
        await insert_order(session_factory, user_id, subtotal=100, shipping_fee=10, total=111)


async def test_discount_cannot_exceed_subtotal(session_factory):
    user_id = await make_user(session_factory)
    with pytest.raises(IntegrityError, match="ck_orders_discount_range"):
        await insert_order(session_factory, user_id, subtotal=100, discount=101, shipping_fee=1)


async def test_unknown_status_rejected(session_factory):
    user_id = await make_user(session_factory)
    with pytest.raises(IntegrityError, match="ck_orders_status"):
        await insert_order(session_factory, user_id, status="lost")


async def test_payment_method_must_be_stripe(session_factory):
    user_id = await make_user(session_factory)
    with pytest.raises(IntegrityError, match="ck_orders_payment_method"):
        await insert_order(session_factory, user_id, payment_method="cod")


async def test_item_quantity_must_be_positive(session_factory, catalog):
    user_id = await make_user(session_factory)
    v = await catalog.variant()
    with pytest.raises(IntegrityError, match="ck_order_items_quantity_positive"):
        await insert_order(session_factory, user_id, items=[(v, 0)])


async def test_one_pending_order_per_user(session_factory):
    user_id = await make_user(session_factory)
    other = await make_user(session_factory)
    await insert_order(session_factory, user_id)
    await insert_order(session_factory, user_id, status="cancelled")
    await insert_order(session_factory, other)
    with pytest.raises(IntegrityError, match="uq_orders_user_id_pending"):
        await insert_order(session_factory, user_id)
