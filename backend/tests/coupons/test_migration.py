from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text

from app.db.base import Base
from app.modules.coupons import models as coupon_models
from tests.catalog.conftest import alembic

from .conftest import add_coupon, insert_order, make_user

PARENT_REVISION = "h9k1m3o5r209"  # chat user foreign keys
FK_NAME = "fk_orders_coupon_id_coupons"


async def _exists(engine, table: str) -> bool:
    async with engine.connect() as conn:
        return await conn.scalar(text("SELECT to_regclass(:t)"), {"t": table}) is not None


async def _fk_definition(engine) -> str | None:
    async with engine.connect() as conn:
        return await conn.scalar(
            text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :n"),
            {"n": FK_NAME},
        )


def test_single_alembic_head():
    out = alembic("heads").stdout
    assert len([line for line in out.splitlines() if "(head)" in line]) == 1, out


async def test_foreign_key_on_orders(engine):
    assert await _fk_definition(engine) == (
        "FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE RESTRICT"
    )


async def test_downgrade_and_upgrade_again(engine, session_factory):
    user_id = await make_user(session_factory)
    order_id = await insert_order(session_factory, user_id)
    coupon_id = await add_coupon(session_factory)
    async with session_factory() as s:
        await s.execute(
            text("UPDATE orders SET coupon_id = :c WHERE id = :o"),
            {"c": coupon_id, "o": order_id},
        )
        await s.commit()

    try:
        alembic("downgrade", PARENT_REVISION)
        assert not await _exists(engine, "coupons")
        assert await _exists(engine, "orders")
        assert await _fk_definition(engine) is None
    finally:
        alembic("upgrade", "head")
    assert await _exists(engine, "coupons")


def _coupons_only(obj, name, type_, reflected, compare_to) -> bool:
    table = obj if type_ == "table" else obj.table
    return table.name == "coupons"


def _coupon_diff(connection) -> list:
    context = MigrationContext.configure(connection, opts={"include_object": _coupons_only})
    return compare_metadata(context, Base.metadata)


async def test_models_match_migration(engine):
    """`alembic check` limited to the coupon table: auth has its own drift on develop."""
    assert coupon_models.Coupon.__tablename__ == "coupons"
    async with engine.connect() as conn:
        assert await conn.run_sync(_coupon_diff) == []
