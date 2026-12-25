"""`/api/admin/variants`. Variants are read through `GET /api/admin/products/{id}`. The chatbot
looks price and stock up in the database, so nothing here reindexes the product."""

from fastapi import APIRouter, Depends

from app.modules.auth.router import bearer_scheme

from .admin_router import Admin, Id, Session
from .admin_schemas import AdminVariantCreate, AdminVariantOut, AdminVariantPatch
from .admin_variant_service import AdminVariantService
from .schemas import error_responses

router = APIRouter(
    prefix="/admin/variants",
    tags=["catalog-admin"],
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)


@router.post(
    "",
    status_code=201,
    responses=error_responses(
        e404="product_not_found", e409="variant_sku_taken", e422="validation_error"
    ),
)
async def create_variant(body: AdminVariantCreate, _: Admin, session: Session) -> AdminVariantOut:
    """The SKU is stored in upper case."""
    return await AdminVariantService(session).create(body)


@router.patch(
    "/{variant_id}",
    responses=error_responses(
        e404="variant_not_found", e409="variant_sku_taken, stock_changed", e422="validation_error"
    ),
)
async def update_variant(
    variant_id: Id, body: AdminVariantPatch, _: Admin, session: Session
) -> AdminVariantOut:
    """Changes only the fields sent; `attributes`, when sent, replaces the whole object.
    `stock` needs `expected_stock`, the stock last read; 409 `stock_changed` if it moved."""
    return await AdminVariantService(session).update(variant_id, body)


@router.delete(
    "/{variant_id}",
    status_code=204,
    responses=error_responses(
        e404="variant_not_found",
        e409="variant_in_use, last_active_variant",
        e422="validation_error",
    ),
)
async def delete_variant(variant_id: Id, _: Admin, session: Session) -> None:
    """Deletes a variant that is in no cart and no order; set its stock to 0 otherwise."""
    await AdminVariantService(session).delete(variant_id)
