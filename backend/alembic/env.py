import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.db.base import Base

# Import model modules here so autogenerate sees them.
from app.modules.auth import models as _auth  # noqa: F401
from app.modules.cart import models as _cart  # noqa: F401
from app.modules.catalog import models as _catalog  # noqa: F401
from app.modules.chatbot import models as _chatbot  # noqa: F401
from app.modules.coupons import models as _coupons  # noqa: F401
from app.modules.orders import models as _orders  # noqa: F401
from app.modules.payments import models as _payments  # noqa: F401

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=get_settings().database_url, target_metadata=target_metadata, literal_binds=True
    )
    with context.begin_transaction():
        context.run_migrations()


def _run(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(get_settings().database_url)
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
