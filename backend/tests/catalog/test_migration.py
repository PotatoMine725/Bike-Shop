from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text

from app.db.base import Base
from app.modules.catalog import models as catalog_models

from .conftest import CATALOG_TABLES, alembic

PARENT_REVISION = "e6h8j0k2n106"


async def _existing_tables(engine) -> set[str]:
    async with engine.connect() as conn:
        found = set()
        for table in CATALOG_TABLES:
            if await conn.scalar(text("SELECT to_regclass(:t)"), {"t": table}) is not None:
                found.add(table)
        return found


async def _unaccent_function_exists(engine) -> bool:
    async with engine.connect() as conn:
        oid = await conn.scalar(text("SELECT to_regprocedure('immutable_unaccent(text)')"))
        return oid is not None


def test_single_alembic_head():
    out = alembic("heads").stdout
    heads = [line for line in out.splitlines() if "(head)" in line]
    assert len(heads) == 1, out


async def test_catalog_tables_exist(engine):
    assert await _existing_tables(engine) == set(CATALOG_TABLES)


async def test_downgrade_to_parent_and_back(engine):
    try:
        alembic("downgrade", PARENT_REVISION)
        assert await _existing_tables(engine) == set()
        # The chatbot migration owns immutable_unaccent; catalog must not drop it.
        assert await _unaccent_function_exists(engine)
    finally:
        alembic("upgrade", "head")
    assert await _existing_tables(engine) == set(CATALOG_TABLES)


def _catalog_only(obj, name, type_, reflected, compare_to) -> bool:
    table = obj if type_ == "table" else obj.table
    return table.name in CATALOG_TABLES


def _catalog_diff(connection) -> list:
    context = MigrationContext.configure(connection, opts={"include_object": _catalog_only})
    return compare_metadata(context, Base.metadata)


async def test_models_match_migration(engine):
    """What `alembic check` compares (columns, types, indexes, unique and foreign keys), limited
    to the catalog tables so that drift in another module does not fail this test."""
    model_tables = {
        mapper.local_table.name
        for mapper in Base.registry.mappers
        if mapper.class_.__module__ == catalog_models.__name__
    }
    assert model_tables == set(CATALOG_TABLES)

    async with engine.connect() as conn:
        assert await conn.run_sync(_catalog_diff) == []


async def test_expected_indexes_exist(engine):
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'")
        )
        defs = {r.indexname: r.indexdef for r in rows}

    plain = [
        "ix_products_category_id_is_active",
        "ix_products_brand_id",
        "ix_product_variants_product_id",
        "ix_product_images_product_id_sort_order",
    ]
    gin = ["ix_products_specs", "ix_products_search_vector"]
    for name in plain:
        assert name in defs, f"missing index {name}"
    for name in gin:
        assert name in defs and "USING gin" in defs[name], f"missing GIN index {name}"

    unique_columns = {
        "categories": "slug",
        "brands": "slug",
        "products": "slug",
        "product_variants": "sku",
    }
    for table, column in unique_columns.items():
        assert any(
            f"ON public.{table} " in d and "UNIQUE" in d and f"({column})" in d
            for d in defs.values()
        ), f"missing UNIQUE index on {table}({column})"
