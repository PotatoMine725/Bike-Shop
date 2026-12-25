"""`/api/admin/products` and `/api/admin/categories`."""

import unicodedata
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Path, Query
from pydantic import AfterValidator
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.chatbot import indexing
from app.modules.chatbot.deps import Principal, require_admin

from .admin_repository import AdminProductFilters
from .admin_schemas import (
    MAX_ID,
    AdminCategoryOut,
    AdminProductCreate,
    AdminProductOut,
    AdminProductPage,
    AdminProductPatch,
    ProductType,
    reject_nul,
)
from .admin_service import AdminProductService
from .schemas import error_responses

# The only place to change when auth gets a shared role check (#137).
Admin = Annotated[Principal, Depends(require_admin)]
Session = Annotated[AsyncSession, Depends(get_session)]
Id = Annotated[int, Path(ge=1, le=MAX_ID)]

router = APIRouter(
    prefix="/admin",
    tags=["catalog-admin"],
    # `require_admin` reads the header itself; this only shows the token in the API docs.
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)

_REFERENCES = "validation_error, category_not_found, brand_not_found, category_type_mismatch"
_CONFLICTS = "product_slug_taken, product_has_no_variants"


def _reindex(tasks: BackgroundTasks, product_id: int) -> None:
    """Updates the chatbot's index once the response is sent: a slow broker delays nobody."""
    tasks.add_task(indexing.enqueue_reindex, "product", product_id)


@router.get("/categories")
async def list_categories(_: Admin, session: Session) -> list[AdminCategoryOut]:
    """Flat list; `type` is the product type that the category accepts (null: any)."""
    return await AdminProductService(session).categories()


@router.get("/products", responses=error_responses(e422="validation_error"))
async def list_products(
    _: Admin,
    session: Session,
    q: Annotated[str | None, Query(max_length=200), AfterValidator(reject_nul)] = None,
    type: ProductType | None = None,
    category_id: Annotated[int | None, Query(ge=1, le=MAX_ID)] = None,
    is_active: bool | None = None,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AdminProductPage:
    """Newest first, with hidden products and products without variants. `q` matches part of the
    name or slug, ignoring case and accents; `category_id` includes its subcategories."""
    # NFC: some keyboards type "ạ" as two characters, which unaccent does not fold.
    q = unicodedata.normalize("NFC", (q or "").strip()) or None
    filters = AdminProductFilters(q, type, category_id, is_active)
    return await AdminProductService(session).list_products(filters, page, page_size)


@router.get(
    "/products/{product_id}",
    responses=error_responses(e404="product_not_found", e422="validation_error"),
)
async def get_product(product_id: Id, _: Admin, session: Session) -> AdminProductOut:
    return await AdminProductService(session).get(product_id)


@router.post(
    "/products", status_code=201, responses=error_responses(e409=_CONFLICTS, e422=_REFERENCES)
)
async def create_product(
    body: AdminProductCreate, _: Admin, session: Session, tasks: BackgroundTasks
) -> AdminProductOut:
    """New products have no variants, so they start hidden."""
    product = await AdminProductService(session).create(body)
    _reindex(tasks, product.id)
    return product


@router.patch(
    "/products/{product_id}",
    responses=error_responses(e404="product_not_found", e409=_CONFLICTS, e422=_REFERENCES),
)
async def update_product(
    product_id: Id, body: AdminProductPatch, _: Admin, session: Session, tasks: BackgroundTasks
) -> AdminProductOut:
    """Changes only the fields sent; `specs`, when sent, replaces the whole object."""
    product = await AdminProductService(session).update(product_id, body)
    if body.model_fields_set:
        _reindex(tasks, product_id)
    return product


@router.delete(
    "/products/{product_id}",
    status_code=204,
    responses=error_responses(
        e404="product_not_found", e409="product_in_use", e422="validation_error"
    ),
)
async def delete_product(
    product_id: Id, _: Admin, session: Session, tasks: BackgroundTasks
) -> None:
    """Deletes a product that is in no cart and no order; hide it (`is_active`) otherwise."""
    await AdminProductService(session).delete(product_id)
    _reindex(tasks, product_id)
