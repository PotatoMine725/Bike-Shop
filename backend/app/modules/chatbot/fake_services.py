"""Fixture-backed catalog and orders: lets the chatbot run, be tested and be evaluated before
TV2's real services exist. Task 24 swaps the dependency functions in `services.py`."""

import json
import unicodedata
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from .chunker import ProductIndexView
from .services import (
    OrderEvent,
    OrderItemView,
    OrderView,
    ProductDetail,
    ProductSummary,
    VariantView,
)

CATALOG_PATH = Path(__file__).resolve().parents[3] / "seed" / "catalog.json"
FIXTURE_UPDATED_AT = datetime(2026, 12, 1, tzinfo=UTC)


def fold(text: str) -> str:
    """Lowercase and strip accents so 'Bảo' matches 'bao'."""
    text = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D").lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


class FakeCatalog:
    """Implements `CatalogService` and `ProductIndexSource` on `seed/catalog.json`."""

    def __init__(self, path: Path = CATALOG_PATH) -> None:
        self._all: list[dict[str, Any]] = json.loads(path.read_text(encoding="utf-8"))

    @property
    def _active(self) -> list[dict[str, Any]]:
        return [p for p in self._all if p["is_active"]]

    @staticmethod
    def _variants(p: dict[str, Any], size: str | None) -> list[dict[str, Any]]:
        if size is None:
            return p["variants"]
        return [v for v in p["variants"] if fold(v["attributes"].get("size", "")) == fold(size)]

    def _summary(self, p: dict[str, Any], size: str | None = None) -> ProductSummary | None:
        variants = self._variants(p, size)
        if not variants:
            return None
        return ProductSummary(
            id=p["id"],
            slug=p["slug"],
            name=p["name"],
            brand=p["brand"]["name"],
            category=p["category"]["name"],
            min_price=min(v["price"] for v in variants),
            in_stock=any(v["stock"] > 0 for v in variants),
            image_url=p["images"][0] if p["images"] else None,
        )

    # CatalogService
    async def search(
        self,
        *,
        query: str | None = None,
        category: str | None = None,
        brand: str | None = None,
        min_price: int | None = None,
        max_price: int | None = None,
        size: str | None = None,
        limit: int = 5,
    ) -> list[ProductSummary]:
        tokens = fold(query).split() if query else []
        out: list[ProductSummary] = []
        for p in self._active:
            if category and p["category"]["slug"] != category:
                continue
            if brand and p["brand"]["slug"] != brand:
                continue
            summary = self._summary(p, size)
            if summary is None:
                continue
            if min_price is not None and summary.min_price < min_price:
                continue
            if max_price is not None and summary.min_price > max_price:
                continue
            haystack = fold(
                " ".join([p["name"], p["description"], p["brand"]["name"], p["category"]["name"]])
            )
            if all(t in haystack for t in tokens):
                out.append(summary)
        return out[:limit]

    async def get_detail(self, product_id: int) -> ProductDetail | None:
        p = next((x for x in self._active if x["id"] == product_id), None)
        if p is None:
            return None
        summary = self._summary(p)
        assert summary is not None
        return ProductDetail(
            **summary.model_dump(),
            description=p["description"],
            specs=p["specs"],
            avg_rating=None,
            variants=[
                VariantView(
                    id=v["id"],
                    sku=v["sku"],
                    attributes=v["attributes"],
                    price=v["price"],
                    compare_at_price=v["compare_at_price"],
                    stock=v["stock"],
                )
                for v in p["variants"]
            ],
        )

    # ProductIndexSource
    async def get_for_index(self, product_id: int) -> ProductIndexView | None:
        p = next((x for x in self._active if x["id"] == product_id), None)
        if p is None:
            return None
        return ProductIndexView(
            id=p["id"],
            name=p["name"],
            type=p["category"]["slug"],
            category_name=p["category"]["name"],
            category_slug=p["category"]["slug"],
            brand_name=p["brand"]["name"],
            brand_slug=p["brand"]["slug"],
            specs=p["specs"],
            description=p["description"],
        )

    async def list_active_ids(self) -> list[int]:
        return sorted(p["id"] for p in self._active)

    async def list_changed_since(self, since: datetime | None) -> list[tuple[int, datetime]]:
        changed = since is None or FIXTURE_UPDATED_AT > since
        return [(p["id"], FIXTURE_UPDATED_AT) for p in self._all] if changed else []


class FakeOrders:
    """Implements `OrderService`. `orders` maps code -> (owner user id, view)."""

    def __init__(self, orders: dict[str, tuple[int, OrderView]] | None = None) -> None:
        self.orders = orders if orders is not None else sample_orders()

    async def get_for_user(self, code: str, user_id: int) -> OrderView | None:
        found = self.orders.get(code)
        return found[1] if found and found[0] == user_id else None


def _order(
    code: str,
    status: str,
    day: int,
    total: int,
    items: list[tuple[str, str, int]],
    history: list[tuple[str, int]],
) -> OrderView:
    return OrderView(
        code=code,
        status=status,
        created_at=datetime(2026, 12, day, 9, 0, tzinfo=UTC),
        total=total,
        items=[OrderItemView(product_name=n, variant_label=v, quantity=q) for n, v, q in items],
        history=[
            OrderEvent(to_status=s, created_at=datetime(2026, 12, d, 10, n, tzinfo=UTC))
            for n, (s, d) in enumerate(history)
        ],
    )


def sample_orders() -> dict[str, tuple[int, OrderView]]:
    return {
        "BK2612-0042": (
            1,
            _order(
                "BK2612-0042",
                "shipping",
                10,
                21_900_000,
                [("Aerion R5 Alloy", "M / Xám", 1)],
                [("pending_payment", 10), ("paid", 10), ("processing", 11), ("shipping", 12)],
            ),
        ),
        "BK2612-0043": (
            1,
            _order(
                "BK2612-0043",
                "delivered",
                3,
                650_000,
                [("Mũ Safeguard Urban", "S/M / Đen", 1)],
                [("pending_payment", 3), ("paid", 3), ("shipping", 4), ("delivered", 6)],
            ),
        ),
        "BK2612-0050": (
            2,
            _order(
                "BK2612-0050",
                "paid",
                14,
                9_900_000,
                [("Cyclova Speed 200", "M / Kem", 1)],
                [("pending_payment", 14), ("paid", 14)],
            ),
        ),
    }


@lru_cache
def default_catalog() -> FakeCatalog:
    return FakeCatalog()


@lru_cache
def default_orders() -> FakeOrders:
    return FakeOrders()
