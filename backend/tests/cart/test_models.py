import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.modules.cart.models import Cart, CartItem

from .conftest import make_user


async def test_one_cart_per_user(session_factory):
    user_id = await make_user(session_factory)
    async with session_factory() as s:
        s.add(Cart(user_id=user_id))
        await s.commit()
        s.add(Cart(user_id=user_id))
        with pytest.raises(IntegrityError):
            await s.commit()


async def test_duplicate_variant_rejected(session_factory, catalog):
    user_id = await make_user(session_factory)
    variant_id = await catalog.variant()
    async with session_factory() as s:
        cart = Cart(user_id=user_id)
        s.add(cart)
        await s.flush()
        s.add(CartItem(cart_id=cart.id, variant_id=variant_id, quantity=1))
        await s.commit()
        s.add(CartItem(cart_id=cart.id, variant_id=variant_id, quantity=2))
        with pytest.raises(IntegrityError):
            await s.commit()


@pytest.mark.parametrize("quantity", [0, -1])
async def test_quantity_must_be_positive(session_factory, catalog, quantity):
    user_id = await make_user(session_factory)
    variant_id = await catalog.variant()
    async with session_factory() as s:
        cart = Cart(user_id=user_id)
        s.add(cart)
        await s.flush()
        s.add(CartItem(cart_id=cart.id, variant_id=variant_id, quantity=quantity))
        with pytest.raises(IntegrityError, match="ck_cart_items_quantity_positive"):
            await s.commit()


async def test_timestamps_default_to_now(session_factory):
    user_id = await make_user(session_factory)
    async with session_factory() as s:
        cart = Cart(user_id=user_id)
        s.add(cart)
        await s.commit()
        row = (
            await s.execute(
                text("SELECT created_at, updated_at FROM carts WHERE id = :id"), {"id": cart.id}
            )
        ).one()
    assert row.created_at is not None and row.created_at.tzinfo is not None
    assert row.updated_at is not None


async def _counts(s) -> tuple[int, int]:
    return (
        await s.scalar(select(func.count()).select_from(Cart)),
        await s.scalar(select(func.count()).select_from(CartItem)),
    )


async def test_delete_user_or_variant_cascades(session_factory, catalog):
    user_a = await make_user(session_factory)
    user_b = await make_user(session_factory)
    v1 = await catalog.variant()
    v2 = await catalog.variant()
    async with session_factory() as s:
        cart_a, cart_b = Cart(user_id=user_a), Cart(user_id=user_b)
        s.add_all([cart_a, cart_b])
        await s.flush()
        s.add_all(
            [
                CartItem(cart_id=cart_a.id, variant_id=v1, quantity=1),
                CartItem(cart_id=cart_a.id, variant_id=v2, quantity=1),
                CartItem(cart_id=cart_b.id, variant_id=v1, quantity=1),
            ]
        )
        await s.commit()

        await s.execute(text("DELETE FROM product_variants WHERE id = :id"), {"id": v2})
        await s.commit()
        assert await _counts(s) == (2, 2)

        await s.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_a})
        await s.commit()
        assert await _counts(s) == (1, 1)

        await s.execute(text("DELETE FROM carts"))
        await s.commit()
        assert await _counts(s) == (0, 0)
