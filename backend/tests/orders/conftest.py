"""Order test fixtures. DB, sessions, catalog rows, users and the API client come from the cart
tests; this file adds helpers that read and write order rows straight in the DB."""

import pytest
from sqlalchemy import text

from app.main import app
from app.modules.payments.deps import get_payment_provider
from tests.cart.conftest import (  # noqa: F401  (fixtures are found by name)
    Catalog,
    api,
    auth,
    cart_rows,
    catalog,
    engine,
    make_user,
    migrated_db,
    put_line,
    session_factory,
)
from tests.payments.fake import FakePaymentProvider

ORDER_TABLES = ("orders", "order_items", "order_status_history", "payments", "stripe_events")

ADDRESS = {
    "recipient": "Nguyễn Văn An",
    "phone": "0901234567",
    "line": "12 Nguyễn Huệ",
    "ward": "Phường Sài Gòn",
    "district": None,
    "province": "TP. Hồ Chí Minh",
}
CHECKOUT_BODY = {"contact_email": "an.nguyen@example.com", "shipping_address": ADDRESS}


@pytest.fixture(autouse=True)
def payments() -> FakePaymentProvider:
    """Every order test pays through the fake: tests never call Stripe."""
    fake = FakePaymentProvider()
    app.dependency_overrides[get_payment_provider] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_payment_provider, None)


async def insert_order(
    factory,
    user_id: str,
    *,
    status: str = "pending_payment",
    subtotal: int = 1_000_000,
    discount: int = 0,
    shipping_fee: int = 150_000,
    total: int | None = None,
    payment_method: str = "stripe",
    items: list[tuple[int | None, int]] = (),
) -> int:
    """Inserts an order (with its items, as (variant_id, quantity), and a pending payment)
    straight into the DB; returns its id."""
    if total is None:
        total = subtotal - discount + shipping_fee
    async with factory() as s:
        order_id = await s.scalar(
            text(
                "INSERT INTO orders (code, user_id, status, subtotal, discount, shipping_fee, "
                "total, contact_email, shipping_address, payment_method, expires_at) VALUES "
                "('BK' || floor(random() * 1e9)::text, :u, :st, :sub, :d, :sh, :t, "
                "'a@example.com', '{}'::jsonb, :pm, now() + interval '35 minutes') RETURNING id"
            ),
            {
                "u": user_id,
                "st": status,
                "sub": subtotal,
                "d": discount,
                "sh": shipping_fee,
                "t": total,
                "pm": payment_method,
            },
        )
        for variant_id, quantity in items:
            await s.execute(
                text(
                    "INSERT INTO order_items (order_id, variant_id, sku, product_name, "
                    "variant_label, unit_price, quantity) "
                    "VALUES (:o, :v, 'SKU', 'Product', '', 1000, :q)"
                ),
                {"o": order_id, "v": variant_id, "q": quantity},
            )
        await s.execute(
            text(
                "INSERT INTO payments (order_id, provider, amount, currency, status, "
                "idempotency_key) VALUES (:o, 'stripe', :t, 'vnd', 'pending', gen_random_uuid())"
            ),
            {"o": order_id, "t": total},
        )
        await s.commit()
        return order_id


async def fetch_all(factory, sql: str, **params) -> list[tuple]:
    async with factory() as s:
        return [tuple(r) for r in await s.execute(text(sql), params)]


async def count(factory, table: str) -> int:
    async with factory() as s:
        return await s.scalar(text(f"SELECT count(*) FROM {table}"))
