"""`/api/admin/products` and `/api/admin/categories`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.auth.router import bearer_scheme
from app.modules.chatbot.deps import Principal, require_admin

from .admin_schemas import MAX_ID, AdminCategoryOut, AdminProductOut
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


@router.get(
    "/products/{product_id}",
    responses=error_responses(e404="product_not_found", e422="validation_error"),
)
async def get_product(product_id: Id, _: Admin, session: Session) -> AdminProductOut:
    return await AdminProductService(session).get(product_id)
