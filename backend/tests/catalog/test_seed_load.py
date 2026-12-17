"""Parsing and validating seed/catalog.json. Pure Python: no database needed."""

import json
from pathlib import Path

import pytest

from app.modules.catalog.seed import SeedError, load_catalog

SEED_PATH = Path(__file__).resolve().parents[2] / "seed" / "catalog.json"


def raw_products() -> list[dict]:
    return json.loads(SEED_PATH.read_text(encoding="utf-8"))


def write_seed(tmp_path: Path, products: list[dict]) -> Path:
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")
    return path


def test_load_real_file_counts():
    data = load_catalog(SEED_PATH)
    raw = raw_products()
    assert len(data.products) == len(raw) == 30
    assert sum(len(p.variants) for p in data.products) == 143
    assert len(data.brands) == 7


def test_min_price_is_lowest_variant_price():
    data = load_catalog(SEED_PATH)
    first = next(p for p in data.products if p.id == 1)
    expected = min(v["price"] for v in raw_products()[0]["variants"])
    assert first.min_price == expected


def test_images_keep_file_order_and_ids_are_kept():
    data = load_catalog(SEED_PATH)
    raw = {p["id"]: p for p in raw_products()}
    for product in data.products:
        assert list(product.images) == raw[product.id]["images"]
        assert [v.id for v in product.variants] == [v["id"] for v in raw[product.id]["variants"]]


def test_category_parents_come_from_mapping():
    data = load_catalog(SEED_PATH)
    parent_of = {c.slug: c.parent_slug for c in data.categories}
    assert parent_of["road"] == "xe-dap"
    assert parent_of["kids"] == "xe-dap"
    assert parent_of["helmet"] == "phu-kien"
    assert parent_of["xe-dap"] is None and parent_of["phu-kien"] is None
    assert len(data.categories) == 11  # 9 leaves + 2 parents


def test_unmapped_category_is_created_without_parent(tmp_path):
    products = raw_products()[:1]
    products[0]["category"] = {"name": "Phanh", "slug": "brake"}
    data = load_catalog(write_seed(tmp_path, products))
    parent_of = {c.slug: c.parent_slug for c in data.categories}
    assert parent_of["brake"] is None


def test_missing_sku_names_the_product(tmp_path):
    products = raw_products()[:2]
    del products[1]["variants"][0]["sku"]
    with pytest.raises(SeedError) as err:
        load_catalog(write_seed(tmp_path, products))
    message = str(err.value)
    assert products[1]["slug"] in message and "sku" in message


def test_duplicate_sku_is_rejected(tmp_path):
    products = raw_products()[:2]
    products[1]["variants"][0]["sku"] = products[0]["variants"][0]["sku"]
    with pytest.raises(SeedError) as err:
        load_catalog(write_seed(tmp_path, products))
    assert products[0]["variants"][0]["sku"] in str(err.value)


def test_product_without_variants_is_rejected(tmp_path):
    products = raw_products()[:1]
    products[0]["variants"] = []
    with pytest.raises(SeedError) as err:
        load_catalog(write_seed(tmp_path, products))
    assert products[0]["slug"] in str(err.value)


def test_product_missing_slug_is_a_seed_error_not_a_crash(tmp_path):
    products = raw_products()[:1]
    del products[0]["slug"]
    with pytest.raises(SeedError) as err:
        load_catalog(write_seed(tmp_path, products))
    assert "slug" in str(err.value)


def test_file_without_products_is_rejected(tmp_path):
    with pytest.raises(SeedError) as err:
        load_catalog(write_seed(tmp_path, []))
    assert "no products" in str(err.value)
