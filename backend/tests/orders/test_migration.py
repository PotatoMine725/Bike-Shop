from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text

from app.db.base import Base
from app.modules.orders import models as order_models
from app.modules.payments import models as payment_models
from tests.catalog.conftest import alembic

from .conftest import ORDER_TABLES

PARENT_REVISION = "c3e5a7b9d014"  # cart tables


async def _existing(engine) -> set[str]:
    async with engine.connect() as conn:
        found = set()
        for table in ORDER_TABLES:
            if await conn.scalar(text("SELECT to_regclass(:t)"), {"t": table}) is not None:
                found.add(table)
        return found


async def _columns(engine, table: str) -> dict[str, tuple]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT column_name, data_type, character_maximum_length, is_nullable "
                "FROM information_schema.columns WHERE table_name = :t"
            ),
            {"t": table},
        )
        return {
            r.column_name: (r.data_type, r.character_maximum_length, r.is_nullable) for r in rows
        }


async def _constraints(engine) -> dict[str, tuple[str, str]]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT conname, contype::text AS contype, pg_get_constraintdef(oid) AS def_ "
                "FROM pg_constraint WHERE conrelid = ANY(ARRAY["
                "'orders'::regclass, 'order_items'::regclass, 'order_status_history'::regclass, "
                "'payments'::regclass, 'stripe_events'::regclass])"
            )
        )
        return {r.conname: (r.contype, r.def_) for r in rows}


async def _indexes(engine) -> dict[str, str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT indexname, indexdef FROM pg_indexes WHERE tablename = ANY(:t)"),
            {"t": list(ORDER_TABLES)},
        )
        return {r.indexname: r.indexdef for r in rows}


def test_single_alembic_head():
    out = alembic("heads").stdout
    assert len([line for line in out.splitlines() if "(head)" in line]) == 1, out


async def test_order_tables_exist(engine):
    assert await _existing(engine) == set(ORDER_TABLES)


async def test_columns_and_types(engine):
    orders = await _columns(engine, "orders")
    assert orders["user_id"] == ("character varying", 255, "NO")
    assert orders["code"] == ("character varying", 20, "NO")
    assert orders["status"] == ("character varying", 20, "NO")
    for money in ("subtotal", "discount", "shipping_fee", "total"):
        assert orders[money] == ("bigint", None, "NO")
    assert orders["coupon_id"] == ("bigint", None, "YES")
    assert orders["contact_email"] == ("character varying", 254, "NO")
    assert orders["shipping_address"] == ("jsonb", None, "NO")
    assert orders["note"] == ("character varying", 500, "YES")
    assert orders["expires_at"] == ("timestamp with time zone", None, "NO")

    items = await _columns(engine, "order_items")
    assert items["variant_id"] == ("bigint", None, "YES")
    assert items["sku"] == ("character varying", 64, "NO")
    assert items["product_name"] == ("character varying", 200, "NO")
    assert items["variant_label"] == ("character varying", 200, "NO")

    history = await _columns(engine, "order_status_history")
    assert history["from_status"] == ("character varying", 20, "YES")
    assert history["changed_by"] == ("character varying", 255, "YES")

    payments = await _columns(engine, "payments")
    assert payments["idempotency_key"] == ("uuid", None, "NO")
    assert payments["refund_idempotency_key"] == ("uuid", None, "YES")
    assert payments["checkout_url"] == ("text", None, "YES")
    assert payments["stripe_refund_id"] == ("character varying", 255, "YES")
    assert payments["refunded_at"] == ("timestamp with time zone", None, "YES")
    assert payments["review_reason"] == ("character varying", 50, "YES")

    events = await _columns(engine, "stripe_events")
    assert set(events) == {"event_id", "type", "processed_at"}


async def test_constraints_and_foreign_keys(engine):
    c = await _constraints(engine)
    assert c["uq_orders_code"] == ("u", "UNIQUE (code)")
    assert c["uq_payments_order_id"] == ("u", "UNIQUE (order_id)")
    assert c["uq_payments_stripe_session_id"][0] == "u"
    assert c["uq_payments_stripe_payment_intent_id"][0] == "u"
    assert c["uq_payments_stripe_refund_id"][0] == "u"
    assert c["stripe_events_pkey"] == ("p", "PRIMARY KEY (event_id)")
    for status in ("pending_payment", "refunding", "refunded", "delivered"):
        assert f"'{status}'" in c["ck_orders_status"][1]
    for status in ("pending", "paid", "cancelled", "refunded", "review"):
        assert f"'{status}'" in c["ck_payments_status"][1]
    assert "subtotal - discount" in c["ck_orders_total_matches"][1]
    assert "'stripe'" in c["ck_orders_payment_method"][1]
    assert "quantity > 0" in c["ck_order_items_quantity_positive"][1]

    fks = {d for t, d in c.values() if t == "f"}
    assert fks == {
        "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT",
        "FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE",
        "FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL",
        "FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL",
    }
    # coupon_id has no FK until #56.
    assert not any("coupon_id" in d for t, d in c.values() if t == "f")


async def test_indexes(engine):
    ix = await _indexes(engine)
    assert "UNIQUE" in ix["uq_orders_user_id_pending"]
    assert "WHERE ((status)::text = 'pending_payment'::text)" in ix["uq_orders_user_id_pending"]
    assert "WHERE ((status)::text = 'pending_payment'::text)" in ix["ix_orders_pending_expires_at"]
    assert "(user_id, created_at DESC)" in ix["ix_orders_user_id_created_at"]
    assert "(status, created_at DESC)" in ix["ix_orders_status_created_at"]
    assert "(order_id)" in ix["ix_order_items_order_id"]
    assert "(variant_id)" in ix["ix_order_items_variant_id"]
    assert "(order_id, created_at, id)" in ix["ix_order_status_history_order_id_created_at"]


async def test_downgrade_and_upgrade_again(engine):
    try:
        alembic("downgrade", PARENT_REVISION)
        assert await _existing(engine) == set()
    finally:
        alembic("upgrade", "head")
    assert await _existing(engine) == set(ORDER_TABLES)


def _order_only(obj, name, type_, reflected, compare_to) -> bool:
    table = obj if type_ == "table" else obj.table
    return table.name in ORDER_TABLES


def _order_diff(connection) -> list:
    context = MigrationContext.configure(connection, opts={"include_object": _order_only})
    return compare_metadata(context, Base.metadata)


async def test_models_match_migration(engine):
    """`alembic check` limited to the order tables: auth has its own drift on develop."""
    modules = {order_models.__name__, payment_models.__name__}
    model_tables = {
        mapper.local_table.name
        for mapper in Base.registry.mappers
        if mapper.class_.__module__ in modules
    }
    assert model_tables == set(ORDER_TABLES)
    async with engine.connect() as conn:
        assert await conn.run_sync(_order_diff) == []
