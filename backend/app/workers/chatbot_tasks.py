import asyncio
import logging

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.modules.chatbot.indexing import TASK_NAME, reconcile_kb, reindex_document
from app.modules.chatbot.llm.factory import create_embedding_provider
from app.modules.chatbot.services import get_product_index_source
from app.workers.celery_app import celery_app

log = logging.getLogger(__name__)


def embed_model_name() -> str:
    """Recorded in `kb_documents.embed_model`; a change forces a full reindex."""
    s = get_settings()
    return f"{s.embed_provider}:{s.embed_model}:{s.embed_dimensions}"


async def _reindex(source_type: str, source_id: str) -> str:
    settings = get_settings()
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    embedder = create_embedding_provider(settings)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        return await reindex_document(
            factory,
            embedder,
            get_product_index_source(factory),
            source_type,
            source_id,
            embed_model=embed_model_name(),
        )
    finally:
        await embedder.aclose()
        await engine.dispose()


@celery_app.task(name=TASK_NAME, bind=True, max_retries=3)
def reindex_document_task(self, source_type: str, source_id: str) -> str:
    try:
        return asyncio.run(_reindex(source_type, source_id))
    except Exception as exc:
        log.warning("reindex %s:%s failed: %s", source_type, source_id, exc)
        raise self.retry(exc=exc, countdown=10 * 2**self.request.retries) from exc


async def _reconcile() -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        return await reconcile_kb(
            factory,
            get_product_index_source(factory),
            embed_model=embed_model_name(),
        )
    finally:
        await engine.dispose()


@celery_app.task(name="chatbot.reconcile_kb")
def reconcile_kb_task() -> int:
    return asyncio.run(_reconcile())
