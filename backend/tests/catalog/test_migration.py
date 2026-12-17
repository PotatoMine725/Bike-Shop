from sqlalchemy import text

from .conftest import CATALOG_TABLES, alembic

CHATBOT_HEAD = "a1c3d5e7f901"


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


async def test_downgrade_to_chatbot_head_and_back(engine):
    try:
        alembic("downgrade", CHATBOT_HEAD)
        assert await _existing_tables(engine) == set()
        # The chatbot migration owns immutable_unaccent; catalog must not drop it.
        assert await _unaccent_function_exists(engine)
    finally:
        alembic("upgrade", "head")
    assert await _existing_tables(engine) == set(CATALOG_TABLES)


def test_models_match_migration(migrated_db):
    """`alembic check` fails when a model has a column, index or constraint the migration lacks."""
    alembic("check")
