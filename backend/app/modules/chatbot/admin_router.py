"""`/api/admin/kb-documents`: admins manage FAQ, policy and guide documents (spec 10.6)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .chunker import document_hash
from .deps import Principal, require_admin
from .errors import ApiError
from .indexing import enqueue_reindex
from .models import KbChunk, KbDocument
from .size_chart import BANG_SIZE_SLUG
from .textutil import slugify

router = APIRouter(prefix="/admin/kb-documents", tags=["chatbot-admin"])

EDITABLE_TYPES = ("faq", "policy", "guide")
PROTECTED = ("policy", "lien-he")  # contact info source (CHAT-088)
MANAGED = ("guide", BANG_SIZE_SLUG)  # generated from size_chart.json
RESERVED = {PROTECTED, MANAGED}
Admin = Annotated[Principal, Depends(require_admin)]
SourceType = Literal["faq", "policy", "guide"]


class KbDocumentOut(BaseModel):
    id: int
    source_type: str
    source_id: str
    title: str
    content: str
    is_active: bool
    updated_at: str
    updated_by: str | None
    indexed: bool


class KbDocumentCreate(BaseModel):
    source_type: SourceType
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=20_000)
    is_active: bool = True


class KbDocumentPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")  # source_type / source_id cannot change

    title: str | None = Field(default=None, min_length=1, max_length=200)
    content: str | None = Field(default=None, min_length=1, max_length=20_000)
    is_active: bool | None = None


class KbDocumentList(BaseModel):
    items: list[KbDocumentOut]
    page: int
    size: int
    total: int


def _out(doc: KbDocument) -> KbDocumentOut:
    # CHAT-085: indexed = content_hash == indexed_hash. A switched-off document has no
    # chunks, so "nothing left to index" counts as indexed.
    indexed = (
        doc.indexed_hash is None if not doc.is_active else doc.content_hash == doc.indexed_hash
    )
    return KbDocumentOut(
        id=doc.id,
        source_type=doc.source_type,
        source_id=doc.source_id,
        title=doc.title,
        content=doc.content,
        is_active=doc.is_active,
        updated_at=doc.updated_at.isoformat(),
        updated_by=doc.updated_by,
        indexed=indexed,
    )


def _session(request: Request) -> AsyncSession:
    return request.app.state.session_factory()


async def _get(session: AsyncSession, doc_id: int) -> KbDocument:
    doc = await session.get(KbDocument, doc_id)
    if doc is None or doc.source_type not in EDITABLE_TYPES:
        raise ApiError(404, "document_not_found", "Không tìm thấy tài liệu.")
    return doc


def _forbid_managed(doc: KbDocument) -> None:
    if (doc.source_type, doc.source_id) == MANAGED:
        raise ApiError(
            409, "managed_document", "Bảng size do hệ thống tạo từ size_chart.json, không sửa tay."
        )


async def _unique_slug(session: AsyncSession, source_type: str, title: str) -> str:
    base = slugify(title)
    taken = set(
        await session.scalars(
            select(KbDocument.source_id).where(
                KbDocument.source_type == source_type, KbDocument.source_id.like(f"{base}%")
            )
        )
    )
    slug, n = base, 1
    while slug in taken or (source_type, slug) in RESERVED:
        n += 1
        slug = f"{base}-{n}"
    return slug


@router.get("", response_model=KbDocumentList)
async def list_documents(
    request: Request,
    _: Admin,
    source_type: SourceType | None = None,
    q: str | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> KbDocumentList:
    where = [KbDocument.source_type.in_([source_type] if source_type else EDITABLE_TYPES)]
    if q:
        where.append(KbDocument.title.ilike(f"%{q}%"))
    async with _session(request) as session:
        total = await session.scalar(select(func.count()).select_from(KbDocument).where(*where))
        rows = await session.scalars(
            select(KbDocument)
            .where(*where)
            .order_by(KbDocument.updated_at.desc(), KbDocument.id.desc())
            .offset((page - 1) * size)
            .limit(size)
        )
        return KbDocumentList(items=[_out(d) for d in rows], page=page, size=size, total=total or 0)


@router.get("/{doc_id}", response_model=KbDocumentOut)
async def get_document(doc_id: int, request: Request, _: Admin) -> KbDocumentOut:
    async with _session(request) as session:
        return _out(await _get(session, doc_id))


@router.post("", response_model=KbDocumentOut, status_code=201)
async def create_document(body: KbDocumentCreate, request: Request, admin: Admin):
    for _ in range(3):  # a concurrent create of the same title can take our slug
        async with _session(request) as session:
            doc = KbDocument(
                source_type=body.source_type,
                source_id=await _unique_slug(session, body.source_type, body.title),
                title=body.title,
                content=body.content,
                content_hash=document_hash(body.title, body.content),
                is_active=body.is_active,
                updated_by=admin.user_id,
            )
            session.add(doc)
            try:
                await session.commit()
            except IntegrityError:
                await session.rollback()
                continue
            await session.refresh(doc)
            out = _out(doc)
        enqueue_reindex(out.source_type, out.source_id)  # after commit: the worker sees the row
        return out
    raise ApiError(409, "conflict", "Không tạo được tài liệu, thử lại.")


@router.patch("/{doc_id}", response_model=KbDocumentOut)
async def update_document(doc_id: int, body: KbDocumentPatch, request: Request, admin: Admin):
    async with _session(request) as session:
        doc = await _get(session, doc_id)
        _forbid_managed(doc)
        if body.is_active is False and (doc.source_type, doc.source_id) == PROTECTED:
            raise ApiError(409, "protected_document", "Tài liệu liên hệ không được tắt.")
        if body.title is not None:
            doc.title = body.title
        if body.content is not None:
            doc.content = body.content
        if body.is_active is not None:
            doc.is_active = body.is_active
        doc.content_hash = document_hash(doc.title, doc.content)
        doc.updated_by = admin.user_id
        if not doc.is_active:  # the bot must stop answering from it right away
            await session.execute(delete(KbChunk).where(KbChunk.document_id == doc.id))
            doc.indexed_hash = doc.indexed_at = doc.embed_model = None
        await session.commit()
        await session.refresh(doc)
        out = _out(doc)
    enqueue_reindex(out.source_type, out.source_id)
    return out


@router.delete("/{doc_id}", status_code=204)
async def delete_document(doc_id: int, request: Request, _: Admin) -> Response:
    async with _session(request) as session:
        doc = await _get(session, doc_id)
        _forbid_managed(doc)
        if (doc.source_type, doc.source_id) == PROTECTED:
            raise ApiError(409, "protected_document", "Tài liệu liên hệ không được xoá.")
        await session.delete(doc)  # chunks go with it (ON DELETE CASCADE)
        await session.commit()
    return Response(status_code=204)


@router.post("/{doc_id}/reindex", status_code=202)
async def reindex_document(doc_id: int, request: Request, _: Admin) -> dict[str, str]:
    async with _session(request) as session:
        doc = await _get(session, doc_id)
        _forbid_managed(doc)
        source_type, source_id = doc.source_type, doc.source_id
    enqueue_reindex(source_type, source_id)
    return {"status": "queued"}
