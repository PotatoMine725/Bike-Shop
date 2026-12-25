"""`/api/admin/products` and `/api/admin/categories`."""

import unicodedata
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from pydantic import AfterValidator
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.chatbot.deps import Principal, require_admin

from .admin_repository import AdminProductFilters
from .admin_schemas import (
    MAX_ID,
    AdminCategoryOut,
    AdminProductOut,
    AdminProductPage,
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
