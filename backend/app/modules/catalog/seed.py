"""Load `seed/catalog.json` into the catalog tables.

This module first parses and validates the file (`load_catalog`, pure Python); writing to the
database comes on top of it.
"""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_SEED_PATH = Path(__file__).resolve().parents[3] / "seed" / "catalog.json"

# The seed file only has flat leaf categories; design.md draws a tree. Leaves not listed here are
# created as roots. Leaf slugs stay as they are because the chatbot's `search_products` uses them.
PARENT_CATEGORIES: dict[str, str] = {
    "road": "xe-dap",
    "mtb": "xe-dap",
    "touring": "xe-dap",
    "hybrid": "xe-dap",
    "kids": "xe-dap",
    "helmet": "phu-kien",
    "light": "phu-kien",
    "lock": "phu-kien",
    "pump": "phu-kien",
}
PARENT_NAMES: dict[str, str] = {"xe-dap": "Xe đạp", "phu-kien": "Phụ kiện"}


class SeedError(Exception):
    """The seed file is unusable; nothing has been written."""


@dataclass(frozen=True)
class CategorySeed:
    slug: str
    name: str
    parent_slug: str | None


@dataclass(frozen=True)
class BrandSeed:
    slug: str
    name: str


@dataclass(frozen=True)
class VariantSeed:
    id: int
    sku: str
    attributes: dict[str, Any]
    price: int
    compare_at_price: int | None
    stock: int
    weight_g: int | None


@dataclass(frozen=True)
class ProductSeed:
    id: int
    slug: str
    name: str
    type: str
    description: str
    specs: dict[str, Any]
    is_active: bool
    category_slug: str
    brand_slug: str
    min_price: int
    variants: tuple[VariantSeed, ...]
    images: tuple[str, ...]


@dataclass(frozen=True)
class CatalogSeed:
    categories: tuple[CategorySeed, ...]  # parents before their leaves
    brands: tuple[BrandSeed, ...]
    products: tuple[ProductSeed, ...]


def load_catalog(path: Path = DEFAULT_SEED_PATH) -> CatalogSeed:
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
    except OSError as exc:
        raise SeedError(f"Cannot read seed file {path}: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise SeedError(f"Seed file {path} is not valid JSON: {exc}") from exc
    if not isinstance(raw, list):
        raise SeedError(f"Seed file {path} must contain a list of products")

    leaves: dict[str, CategorySeed] = {}
    brands: dict[str, BrandSeed] = {}
    products: list[ProductSeed] = []
    seen_skus: dict[str, str] = {}  # sku -> slug of the product that owns it

    for index, item in enumerate(raw):
        label = _label(item, index)
        slug = _require(item, "slug", label)
        category = _require(item, "category", label)
        brand = _require(item, "brand", label)
        category_slug = _require(category, "slug", f"{label} category")
        brand_slug = _require(brand, "slug", f"{label} brand")
        parent = PARENT_CATEGORIES.get(category_slug)
        leaves.setdefault(
            category_slug,
            CategorySeed(category_slug, _require(category, "name", f"{label} category"), parent),
        )
        brands.setdefault(brand_slug, BrandSeed(brand_slug, _require(brand, "name", label)))

        variants = _variants(_require(item, "variants", label), label, seen_skus, slug)
        if not variants:
            raise SeedError(f"{label}: has no variants, cannot compute min_price")
        products.append(
            ProductSeed(
                id=_require(item, "id", label),
                slug=slug,
                name=_require(item, "name", label),
                type=_require(item, "type", label),
                description=item.get("description", ""),
                specs=item.get("specs", {}),
                is_active=item.get("is_active", True),
                category_slug=category_slug,
                brand_slug=brand_slug,
                min_price=min(v.price for v in variants),
                variants=variants,
                images=tuple(item.get("images", [])),
            )
        )

    return CatalogSeed(
        categories=_with_parents(leaves),
        brands=tuple(brands.values()),
        products=tuple(products),
    )


def _label(item: Any, index: int) -> str:
    """How to name a product in error messages, even when its own fields are missing."""
    if isinstance(item, dict):
        for key in ("slug", "id"):
            if key in item:
                return f"product {item[key]!r}"
    return f"product #{index} in file"


def _require(source: Any, key: str, where: str) -> Any:
    if not isinstance(source, dict) or source.get(key) is None:
        raise SeedError(f"{where}: missing required field {key!r}")
    return source[key]


def _variants(
    raw: Any, label: str, seen_skus: dict[str, str], product_slug: str
) -> tuple[VariantSeed, ...]:
    if not isinstance(raw, list):
        raise SeedError(f"{label}: 'variants' must be a list")
    out = []
    for position, v in enumerate(raw):
        where = f"{label} variant #{position}"
        sku = _require(v, "sku", where)
        if sku in seen_skus:
            raise SeedError(f"{where}: duplicate sku {sku!r} (also used by {seen_skus[sku]!r})")
        seen_skus[sku] = product_slug
        out.append(
            VariantSeed(
                id=_require(v, "id", where),
                sku=sku,
                attributes=v.get("attributes", {}),
                price=_require(v, "price", where),
                compare_at_price=v.get("compare_at_price"),
                stock=v.get("stock", 0),
                weight_g=v.get("weight_g"),
            )
        )
    return tuple(out)


def _with_parents(leaves: dict[str, CategorySeed]) -> tuple[CategorySeed, ...]:
    """Prepend the parent categories that at least one leaf points to."""
    parent_slugs = list(dict.fromkeys(c.parent_slug for c in leaves.values() if c.parent_slug))
    parents = [CategorySeed(slug, PARENT_NAMES[slug], None) for slug in parent_slugs]
    return (*parents, *leaves.values())
