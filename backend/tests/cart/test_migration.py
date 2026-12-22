from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text

from app.db.base import Base
from app.modules.cart import models as cart_models

from .conftest import CART_TABLES, alembic

PARENT_REVISION = "b2d4f6a8c012"


async def _existing(engine) -> set[str]:
    async with engine.connect() as conn:
        found = set()
        for table in CART_TABLES:
            if await conn.scalar(text("SELECT to_regclass(:t)"), {"t": table}) is not None:
                found.add(table)
        return found


def test_single_alembic_head():
    out = alembic("heads").stdout
    assert len([line for line in out.splitlines() if "(head)" in line]) == 1, out


async def test_cart_tables_and_constraints(engine):
    assert await _existing(engine) == set(CART_TABLES)
    async with engine.connect() as conn:
        user_id = (
            await conn.execute(
                text(
                    "SELECT data_type, character_maximum_length, is_nullable "
                    "FROM information_schema.columns "
                    "WHERE table_name = 'carts' AND column_name = 'user_id'"
                )
            )
        ).one()
        constraints = {
            r.conname: (r.contype, r.def_)
            for r in await conn.execute(
                text(
                    "SELECT conname, contype::text AS contype, pg_get_constraintdef(oid) AS def_ "
                    "FROM pg_constraint WHERE conrelid IN "
                    "('carts'::regclass, 'cart_items'::regclass)"
                )
            )
        }
        indexes = {
            r.indexname: r.indexdef
            for r in await conn.execute(
                text("SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'cart_items'")
            )
        }

    assert tuple(user_id) == ("character varying", 255, "NO")
    assert constraints["uq_carts_user_id"] == ("u", "UNIQUE (user_id)")
    assert constraints["uq_cart_items_cart_id_variant_id"] == ("u", "UNIQUE (cart_id, variant_id)")
    assert constraints["ck_cart_items_quantity_positive"][0] == "c"
    assert "quantity > 0" in constraints["ck_cart_items_quantity_positive"][1]
    fks = {d for t, d in constraints.values() if t == "f"}
    assert fks == {
        "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE",
        "FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE",
        "FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE",
    }
    assert "(variant_id)" in indexes["ix_cart_items_variant_id"]


async def test_downgrade_and_upgrade_again(engine):
    try:
        alembic("downgrade", PARENT_REVISION)
        assert await _existing(engine) == set()
    finally:
        alembic("upgrade", "head")
    assert await _existing(engine) == set(CART_TABLES)


def _cart_only(obj, name, type_, reflected, compare_to) -> bool:
    table = obj if type_ == "table" else obj.table
    return table.name in CART_TABLES


def _cart_diff(connection) -> list:
    context = MigrationContext.configure(connection, opts={"include_object": _cart_only})
    return compare_metadata(context, Base.metadata)


async def test_models_match_migration(engine):
    """`alembic check` limited to the cart tables: auth has its own drift on develop."""
    model_tables = {
        mapper.local_table.name
        for mapper in Base.registry.mappers
        if mapper.class_.__module__ == cart_models.__name__
    }
    assert model_tables == set(CART_TABLES)
    async with engine.connect() as conn:
        assert await conn.run_sync(_cart_diff) == []
