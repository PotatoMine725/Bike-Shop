"""The four chat tools (spec section 8). Read-only; every failure is returned to the model
as `{"error": {...}}`, never raised, so one bad call cannot break a turn."""

import asyncio
import logging
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from .llm.types import ToolSpec
from .services import CatalogService, OrderService
from .size_chart import SizeChart, load_size_chart  # noqa: F401  (re-exported for callers)

log = logging.getLogger(__name__)

BikeType = Literal["road", "mtb", "touring", "hybrid", "kids"]
MAX_SEARCH_RESULTS = 5
MAX_DESCRIPTION_CHARS = 600
OVER_BUDGET_PERCENT = 10  # CHAT-069
TOOL_TIMEOUT_S = 5.0

# CHAT-065: the only place that maps order statuses to Vietnamese labels.
STATUS_LABELS = {
    "pending_payment": "Chờ thanh toán",
    "paid": "Đã thanh toán",
    "processing": "Đang xử lý",
    "shipping": "Đang giao",
    "delivered": "Đã giao",
    "cancelled": "Đã huỷ",
    "refunding": "Đang hoàn tiền",
    "refunded": "Đã hoàn tiền",
}


def status_label(status: str) -> str:
    return STATUS_LABELS.get(status, status)


class SearchProductsArgs(BaseModel):
    query: str | None = Field(default=None, max_length=200)
    category: str | None = None
    brand: str | None = None
    min_price: int | None = Field(default=None, ge=0)
    max_price: int | None = Field(default=None, ge=0)
    size: str | None = None
    limit: int = Field(default=MAX_SEARCH_RESULTS, ge=1, le=MAX_SEARCH_RESULTS)


class ProductDetailArgs(BaseModel):
    product_id: int


class FrameSizeArgs(BaseModel):
    height_cm: int = Field(ge=80, le=210)
    bike_type: BikeType


class OrderStatusArgs(BaseModel):
    order_code: str = Field(min_length=1, max_length=40)


TOOL_SPECS: list[ToolSpec] = [
    ToolSpec(
        name="search_products",
        description=(
            "Tìm sản phẩm trong cửa hàng theo từ khoá, danh mục, hãng, khoảng giá (VND) hoặc size. "
            "Trả tối đa 5 sản phẩm còn bán, kèm giá thấp nhất và tình trạng còn hàng."
        ),
        parameters={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": (
                        "Chỉ dùng cho tên, thương hiệu, chất liệu hoặc tính năng (ví dụ "
                        "'carbon'); mọi từ đều phải khớp. Không ghi 'xe đạp' hay loại xe vào đây."
                    ),
                },
                "category": {
                    "type": "string",
                    "description": (
                        "Một slug mỗi lần gọi: road, mtb, touring, hybrid, kids, helmet, light, "
                        "lock, pump. Cần nhiều loại thì gọi nhiều lần."
                    ),
                },
                "brand": {"type": "string", "description": "Slug thương hiệu"},
                "min_price": {"type": "integer", "description": "Giá tối thiểu (VND)"},
                "max_price": {
                    "type": "integer",
                    "description": (
                        "Ngân sách hoặc giá tối đa khách nói (VND), giữ nguyên, không tự nâng. "
                        "Kết quả tự kèm sản phẩm vượt tối đa 10%, đánh dấu over_budget_by."
                    ),
                },
                "size": {"type": "string", "description": "Size cần còn hàng, ví dụ 'M'"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 5},
            },
        },
    ),
    ToolSpec(
        name="get_product_detail",
        description="Lấy chi tiết một sản phẩm: mô tả, thông số, giá và tồn kho từng size/màu.",
        parameters={
            "type": "object",
            "properties": {"product_id": {"type": "integer"}},
            "required": ["product_id"],
        },
    ),
    ToolSpec(
        name="recommend_frame_size",
        description="Gợi ý size khung xe theo chiều cao (cm) và loại xe, theo bảng size của shop.",
        parameters={
            "type": "object",
            "properties": {
                "height_cm": {"type": "integer", "minimum": 80, "maximum": 210},
                "bike_type": {
                    "type": "string",
                    "enum": ["road", "mtb", "touring", "hybrid", "kids"],
                },
            },
            "required": ["height_cm", "bike_type"],
        },
    ),
    ToolSpec(
        name="get_order_status",
        description=(
            "Tra cứu trạng thái đơn hàng của khách đang đăng nhập theo mã đơn (ví dụ BK2612-0042). "
            "Chỉ dùng khi khách hỏi về đơn của chính họ."
        ),
        parameters={
            "type": "object",
            "properties": {"order_code": {"type": "string"}},
            "required": ["order_code"],
        },
    ),
]


@dataclass
class ToolContext:
    """Per-request context. `user_id` comes from the authenticated request, never from the
    model (CHAT-062)."""

    user_id: str | None
    catalog: CatalogService
    orders: OrderService
    size_chart: SizeChart


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": {"code": code, "message": message}}


def _product_url(slug: str) -> str:
    return f"/products/{slug}"


async def _search_products(args: SearchProductsArgs, ctx: ToolContext) -> dict[str, Any]:
    async def search(min_price: int | None, max_price: int | None, limit: int):
        found = await ctx.catalog.search(
            query=args.query,
            category=args.category,
            brand=args.brand,
            min_price=min_price,
            max_price=max_price,
            size=args.size,
            limit=limit,
        )
        return found[:limit]

    found = await search(args.min_price, args.max_price, args.limit)
    # CHAT-069: slots the budget leaves free go to products up to 10% over it. A second
    # search, so that over-budget items never push out in-budget ones. The band is narrow: take
    # all of it (100 is the catalog's page cap) and keep the items closest to the budget.
    if args.max_price is not None and len(found) < args.limit:
        over = await search(
            max(args.min_price or 0, args.max_price + 1),
            args.max_price * (100 + OVER_BUDGET_PERCENT) // 100,
            100,
        )
        found += sorted(over, key=lambda p: p.min_price)[: args.limit - len(found)]
    return {
        "items": [
            {
                "product_id": p.id,
                "name": p.name,
                "brand": p.brand,
                "category": p.category,
                "min_price": p.min_price,
                "in_stock": p.in_stock,
                "image_url": p.image_url,
                "url": _product_url(p.slug),
                **(
                    {"over_budget_by": p.min_price - args.max_price}
                    if args.max_price is not None and p.min_price > args.max_price
                    else {}
                ),
            }
            for p in found
        ]
    }


async def _get_product_detail(args: ProductDetailArgs, ctx: ToolContext) -> dict[str, Any]:
    detail = await ctx.catalog.get_detail(args.product_id)
    if detail is None:
        return _error("not_found", "Không tìm thấy sản phẩm này.")
    description = detail.description
    if len(description) > MAX_DESCRIPTION_CHARS:
        description = description[: MAX_DESCRIPTION_CHARS - 1] + "…"
    return {
        "product_id": detail.id,
        "name": detail.name,
        "brand": detail.brand,
        "category": detail.category,
        "description": description,
        "specs": detail.specs,
        "rating": detail.avg_rating,
        "image_url": detail.image_url,
        "variants": [
            {
                "variant_id": v.id,
                "attributes": v.attributes,
                "price": v.price,
                "compare_at_price": v.compare_at_price,
                "stock": v.stock,
            }
            for v in detail.variants
        ],
        "url": _product_url(detail.slug),
    }


async def _recommend_frame_size(args: FrameSizeArgs, ctx: ToolContext) -> dict[str, Any]:
    rows = ctx.size_chart.get(args.bike_type, [])
    for i, row in enumerate(rows):
        last = i == len(rows) - 1
        upper_ok = args.height_cm <= row["max_cm"] if last else args.height_cm < row["max_cm"]
        if row["min_cm"] <= args.height_cm and upper_ok:
            return {
                "size": row["size"],
                "height_range_cm": [row["min_cm"], row["max_cm"]],
                "note": row["note"],
            }
    lo, hi = (rows[0]["min_cm"], rows[-1]["max_cm"]) if rows else (0, 0)
    return _error(
        "out_of_range",
        f"Bảng size cho loại xe này chỉ áp dụng từ {lo} đến {hi} cm.",
    )


async def _get_order_status(args: OrderStatusArgs, ctx: ToolContext) -> dict[str, Any]:
    if ctx.user_id is None:
        return _error("login_required", "Cần đăng nhập để tra cứu đơn hàng.")
    code = args.order_code.strip().upper()
    order = await ctx.orders.get_for_user(code, ctx.user_id)
    if order is None:  # missing and someone else's order must look identical
        return _error("not_found", "Không tìm thấy đơn hàng với mã này trong tài khoản của bạn.")
    history = sorted(order.history, key=lambda e: e.created_at)  # stable: ties keep source order
    return {
        "code": order.code,
        "status": order.status,
        "status_label": status_label(order.status),
        "created_at": order.created_at.isoformat(),
        "total": order.total,
        "items": [
            {
                "product_name": i.product_name,
                "variant_label": i.variant_label,
                "quantity": i.quantity,
            }
            for i in order.items
        ],
        "history": [
            {
                "status": e.to_status,
                "status_label": status_label(e.to_status),
                "at": e.created_at.isoformat(),
            }
            for e in history
        ],
    }


_HANDLERS: dict[str, tuple[type[BaseModel], Any]] = {
    "search_products": (SearchProductsArgs, _search_products),
    "get_product_detail": (ProductDetailArgs, _get_product_detail),
    "recommend_frame_size": (FrameSizeArgs, _recommend_frame_size),
    "get_order_status": (OrderStatusArgs, _get_order_status),
}


async def execute_tool(
    name: str,
    raw_arguments: dict[str, Any],
    ctx: ToolContext,
    *,
    timeout: float = TOOL_TIMEOUT_S,
) -> dict[str, Any]:
    """Validate, run with a time limit, and always return a JSON-serializable dict."""
    entry = _HANDLERS.get(name)
    if entry is None:
        return _error("unknown_tool", f"Không có công cụ tên '{name}'.")
    model, handler = entry
    if not isinstance(raw_arguments, dict):
        return _error("invalid_arguments", "Tham số phải là một đối tượng JSON.")
    try:
        args = model.model_validate(raw_arguments)
    except ValidationError as exc:
        first = exc.errors()[0]
        field = ".".join(str(p) for p in first["loc"]) or "arguments"
        return _error("invalid_arguments", f"Tham số '{field}' không hợp lệ: {first['msg']}")
    try:
        return await asyncio.wait_for(handler(args, ctx), timeout)
    except TimeoutError:
        return _error("timeout", "Công cụ phản hồi quá chậm, thử lại sau.")
    except Exception:
        log.exception("Tool %s failed", name)
        return _error("internal_error", "Công cụ gặp lỗi tạm thời.")
