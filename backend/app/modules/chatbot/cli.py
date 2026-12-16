"""Operator commands: `python -m app.modules.chatbot.cli <command>`."""

import argparse
import asyncio
from collections import Counter
from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

from .indexing import SessionFactory, reindex_document
from .llm.base import LLMProvider
from .llm.factory import create_embedding_provider
from .models import KbDocument
from .services import ProductIndexSource, get_product_index_source


async def reindex_all(
    session_factory: SessionFactory,
    embedder: LLMProvider,
    source: ProductIndexSource,
    *,
    embed_model: str,
    out: Callable[[str], None] = print,
) -> dict[str, int]:
    """Reindex every stored document plus every active product, one by one. Documents that
    are already up to date are skipped, so it is safe to re-run after a crash."""
    async with session_factory() as session:
        stored = (await session.execute(select(KbDocument.source_type, KbDocument.source_id))).all()
    targets = {(t, i) for t, i in stored} | {
        ("product", str(pid)) for pid in await source.list_active_ids()
    }
    ordered = sorted(targets)
    counts: Counter[str] = Counter()
    for n, (source_type, source_id) in enumerate(ordered, 1):
        outcome = await reindex_document(
            session_factory, embedder, source, source_type, source_id, embed_model=embed_model
        )
        counts[outcome] += 1
        out(f"{n}/{len(ordered)} {source_type}:{source_id} {outcome}")
    return dict(counts)


async def _main(args: argparse.Namespace) -> None:
    from app.workers.chatbot_tasks import embed_model_name

    settings = get_settings()
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    embedder = create_embedding_provider(settings)
    try:
        if args.command == "reindex-all":
            print(
                await reindex_all(
                    factory, embedder, get_product_index_source(), embed_model=embed_model_name()
                )
            )
    finally:
        await embedder.aclose()
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.modules.chatbot.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("reindex-all", help="re-embed every KB document and active product")
    asyncio.run(_main(parser.parse_args()))


if __name__ == "__main__":
    main()
