from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.modules.chatbot.errors import ApiError

from .repository import ProductFilters
from .schemas import (
    NO_NUL,
    BrandOut,
    CategoryNode,
    ErrorBody,
    ProductDetailOut,
    ProductPage,
    ProductSort,
)
from .service import SqlCatalogService

router = APIRouter(tags=["catalog"])


def get_catalog(request: Request) -> SqlCatalogService:
    state = request.app.state
    return SqlCatalogService(state.session_factory, getattr(state, "redis", None))


Catalog = Annotated[SqlCatalogService, Depends(get_catalog)]


@router.get("/products", response_model=ProductPage, responses={422: {"model": ErrorBody}})
async def list_products(
    catalog: Catalog,
    q: Annotated[str | None, Query(max_length=200, pattern=NO_NUL)] = None,
    category: Annotated[str | None, Query(pattern=NO_NUL)] = None,
    brand: Annotated[str | None, Query(pattern=NO_NUL)] = None,
    min_price: Annotated[int | None, Query(ge=0)] = None,
    max_price: Annotated[int | None, Query(ge=0)] = None,
    frame_size: Annotated[str | None, Query(max_length=50, pattern=NO_NUL)] = None,
    sort: ProductSort = ProductSort.newest,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ProductPage:
    if min_price is not None and max_price is not None and min_price > max_price:
        raise ApiError(422, "validation_error", "min_price: must not exceed max_price")
    return await catalog.list_products(
        ProductFilters(
            (q or "").strip() or None,
            category,
            brand,
            min_price,
            max_price,
            frame_size,
            sort,
            page,
            page_size,
        )
    )


@router.get(
    "/products/{slug}",
    response_model=ProductDetailOut,
    responses={404: {"model": ErrorBody}},
)
async def get_product(slug: str, catalog: Catalog) -> ProductDetailOut:
    return await catalog.get_by_slug(slug)


@router.get("/categories", response_model=list[CategoryNode])
async def list_categories(catalog: Catalog) -> list[CategoryNode]:
    return await catalog.categories()


@router.get("/brands", response_model=list[BrandOut])
async def list_brands(catalog: Catalog) -> list[BrandOut]:
    return await catalog.brands()
