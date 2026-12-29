"""Operator commands: `python -m app.modules.chatbot.cli <command>`."""

import argparse
import asyncio
import json
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

from .chunker import document_hash
from .indexing import SessionFactory, enqueue_reindex, reindex_document
from .llm.base import LLMProvider
from .llm.factory import create_embedding_provider
from .models import KbDocument
from .services import ProductIndexSource, get_product_index_source
from .size_chart import (
    BANG_SIZE_SLUG,
    BANG_SIZE_TITLE,
    KB_DIR,
    load_size_chart,
    render_size_guide,
)

EVAL_CASES = Path(__file__).resolve().parents[3] / "tests" / "chatbot_eval" / "cases.yaml"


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


def _read_markdown(kb_dir: Path) -> list[tuple[str, str, str, str]]:
    """(source_type, slug, title, content) for every `kb/<type>/<slug>.md`. The first line is
    `# Title`; the rest is the content."""
    docs = []
    for source_type in ("faq", "policy", "guide"):
        for path in sorted((kb_dir / source_type).glob("*.md")):
            first, _, rest = path.read_text(encoding="utf-8").partition("\n")
            docs.append((source_type, path.stem, first.removeprefix("# ").strip(), rest.strip()))
    return docs


async def seed_kb(
    session_factory: SessionFactory,
    kb_dir: Path,
    *,
    force: bool = False,
    enqueue: Callable[[str, str], None] = enqueue_reindex,
) -> dict[str, int]:
    """CHAT-048. Adds documents that do not exist yet; never touches what an admin edited
    unless `force`. The `bang-size` guide is regenerated from size_chart.json every time."""
    docs = [(t, s, ti, c, False) for t, s, ti, c in _read_markdown(kb_dir)]
    chart = load_size_chart(kb_dir / "size_chart.json")
    docs.append(("guide", BANG_SIZE_SLUG, BANG_SIZE_TITLE, render_size_guide(chart), True))

    counts = {"created": 0, "skipped": 0, "overwritten": 0}
    changed: list[tuple[str, str]] = []
    async with session_factory() as session:
        for source_type, slug, title, content, managed in docs:
            digest = document_hash(title, content)
            doc = await session.scalar(
                select(KbDocument).where(
                    KbDocument.source_type == source_type, KbDocument.source_id == slug
                )
            )
            if doc is None:
                session.add(
                    KbDocument(
                        source_type=source_type,
                        source_id=slug,
                        title=title,
                        content=content,
                        content_hash=digest,
                    )
                )
                counts["created"] += 1
            elif (managed or force) and (
                (doc.title, doc.content, doc.content_hash) != (title, content, digest)
            ):
                doc.title, doc.content, doc.content_hash, doc.is_active = (
                    title,
                    content,
                    digest,
                    True,
                )
                counts["overwritten"] += 1
            else:
                counts["skipped"] += 1
                continue
            changed.append((source_type, slug))
        await session.commit()
    for source_type, slug in changed:  # after commit: the worker must see the rows
        enqueue(source_type, slug)
    return counts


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
                    factory,
                    embedder,
                    get_product_index_source(factory),
                    embed_model=embed_model_name(),
                )
            )
        elif args.command == "eval":
            from .evaluation import load_cases, run_eval
            from .fake_services import default_catalog, default_orders
            from .llm.factory import create_chat_provider

            llm = create_chat_provider(settings)
            try:
                summary = await run_eval(
                    load_cases(EVAL_CASES),
                    session_factory=factory,
                    llm=llm,
                    embedder=embedder,
                    catalog=default_catalog(),
                    orders=default_orders(),
                    settings=settings,
                    out_path=Path(args.out),
                )
            finally:
                await llm.aclose()
            print(json.dumps(summary, ensure_ascii=False, indent=2))
            print(f"Report written to {args.out}")
            if not summary["passed"]:
                raise SystemExit(1)
        elif args.command == "seed-kb":
            print(await seed_kb(factory, KB_DIR, force=args.force))
    finally:
        await embedder.aclose()
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.modules.chatbot.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser(
        "reindex-all",
        help="re-embed every KB document and every active product in the catalog "
        "(seed the catalog first: python -m app.modules.catalog.seed)",
    )
    ev = sub.add_parser(
        "eval",
        help="run the 30-case evaluation against the configured LLM (tools read the fixture "
        "catalog; retrieval reads the DB, so run catalog seed, seed-kb and reindex-all first)",
    )
    ev.add_argument("--out", default="eval-report.json", help="where to write the JSON report")
    seed = sub.add_parser("seed-kb", help="add FAQ/policy/guide documents from kb/*")
    seed.add_argument("--force", action="store_true", help="overwrite documents already in DB")
    asyncio.run(_main(parser.parse_args()))


if __name__ == "__main__":
    main()
