"""`PUT /api/admin/products/{id}/images`: the body is the whole list, in order."""

import pytest
from sqlalchemy import text

from tests.orders.conftest import fetch_all

from .conftest import SHOP_URL
from .helpers import error

NEW = SHOP_URL.format("new")


def url_of(product_id: int) -> str:
    return f"/api/admin/products/{product_id}/images"


async def rows(factory) -> list[tuple]:
    """Every image row: (id, product_id, variant_id, url, sort_order)."""
    return await fetch_all(
        factory,
        "SELECT id, product_id, variant_id, url, sort_order FROM product_images ORDER BY id",
    )


async def put(api, admin, product_id: int, images: list[dict]):
    return await api.put(url_of(product_id), json={"images": images}, headers=admin)


async def rejected(api, admin, factory, product_id: int, body) -> tuple[int, str]:
    """Sends `body`, checks that no image row changed, returns (status, code)."""
    before = await rows(factory)
    r = await api.put(url_of(product_id), json=body, headers=admin)
    assert await rows(factory) == before
    return error(r)


@pytest.fixture
async def shop(catalog) -> dict:
    """A product with one variant and three seeded images."""
    product = await catalog.product()
    variant = await catalog.variant(product_id=product)
    images = [await catalog.image(product, f"/placeholder/{n}.png", sort_order=n) for n in range(3)]
    return {"product": product, "variant": variant, "images": images}


async def test_add_reorder_attach_remove(api, admin, cloudinary, session_factory, shop):
    p, v = shop["product"], shop["variant"]
    first, second, third = shop["images"]

    r = await put(api, admin, p, [{"id": third}, {"url": NEW, "variant_id": v}, {"id": first}])

    assert r.status_code == 200, r.text
    images = r.json()["images"]
    new_id = images[1]["id"]
    assert new_id not in shop["images"]
    assert images == [
        {"id": third, "url": "/placeholder/2.png", "variant_id": None, "sort_order": 0},
        {"id": new_id, "url": NEW, "variant_id": v, "sort_order": 1},
        {"id": first, "url": "/placeholder/0.png", "variant_id": None, "sort_order": 2},
    ]
    assert second not in [row[0] for row in await rows(session_factory)]
    detail = await api.get(f"/api/admin/products/{p}", headers=admin)
    assert detail.json()["images"] == images


async def test_first_image_is_the_cover(api, admin, cloudinary, session_factory, shop):
    p = shop["product"]

    r = await put(api, admin, p, [{"url": NEW}, {"id": shop["images"][0]}])

    assert r.status_code == 200, r.text
    [(slug,)] = await fetch_all(session_factory, "SELECT slug FROM products WHERE id = :p", p=p)
    [item] = (await api.get("/api/products")).json()["items"]
    assert item["image_url"] == NEW
    assert (await api.get(f"/api/products/{slug}")).json()["images"][0]["url"] == NEW


async def test_empty_list_removes_all(api, admin, session_factory, shop):
    r = await put(api, admin, shop["product"], [])

    assert (r.status_code, r.json()) == (200, {"images": []})
    assert await rows(session_factory) == []


@pytest.mark.parametrize("sent", [{"variant_id": None}, {}], ids=["null", "omitted"])
async def test_detach_variant(api, admin, catalog, session_factory, shop, sent):
    p = shop["product"]
    image = await catalog.image(p, "/placeholder/v.png", variant_id=shop["variant"])

    r = await put(api, admin, p, [{"id": image} | sent])

    assert r.status_code == 200, r.text
    assert await rows(session_factory) == [(image, p, None, "/placeholder/v.png", 0)]


async def test_same_list_twice_adds_nothing(api, admin, cloudinary, session_factory, shop):
    body = [{"id": shop["images"][0]}, {"url": NEW}]

    first = await put(api, admin, shop["product"], body)
    second = await put(api, admin, shop["product"], body)

    assert (first.status_code, second.status_code) == (200, 200)
    assert [(row[3], row[4]) for row in await rows(session_factory)] == [
        ("/placeholder/0.png", 0),
        (NEW, 1),
    ]


@pytest.mark.parametrize("foreign", ["other-product", "unknown"])
async def test_foreign_image_is_422(api, admin, catalog, session_factory, shop, foreign):
    other = await catalog.image(await catalog.product(), "/placeholder/other.png")
    image = {"other-product": other, "unknown": 999_999}[foreign]
    body = {"images": [{"id": shop["images"][0]}, {"id": image}]}

    got = await rejected(api, admin, session_factory, shop["product"], body)

    assert got == (422, "image_not_in_product")


@pytest.mark.parametrize("foreign", ["other-product", "unknown"])
async def test_foreign_variant_is_422(api, admin, catalog, session_factory, shop, foreign):
    other = await catalog.variant()
    variant = {"other-product": other, "unknown": 999_999}[foreign]
    body = {"images": [{"id": shop["images"][0], "variant_id": variant}]}

    got = await rejected(api, admin, session_factory, shop["product"], body)

    assert got == (422, "variant_not_in_product")


@pytest.mark.parametrize(
    "url",
    [
        "https://res.cloudinary.com/other-cloud/image/upload/v1/a.webp",
        "https://evil.com/a.png",
        "/placeholder/a.png",
    ],
)
async def test_foreign_url_is_422(api, admin, cloudinary, session_factory, shop, url):
    body = {"images": [{"url": NEW}, {"url": url}]}

    got = await rejected(api, admin, session_factory, shop["product"], body)

    assert got == (422, "invalid_image_url")


async def test_ten_images_are_accepted(api, admin, cloudinary, shop):
    r = await put(api, admin, shop["product"], [{"url": SHOP_URL.format(n)} for n in range(10)])

    assert r.status_code == 200, r.text
    assert [i["sort_order"] for i in r.json()["images"]] == list(range(10))


@pytest.mark.parametrize(
    "body",
    [
        {"images": [{"url": SHOP_URL.format(n)} for n in range(11)]},
        {"images": [{"id": 1}, {"id": 1}]},
        {"images": [{"id": 1, "url": NEW}]},
        {"images": [{}]},
        {"images": [{"id": None, "url": None}]},
        {"images": [{"id": 1, "alt": "x"}]},
        {"images": [{"url": SHOP_URL.format("a" * 500)}]},
        {"images": [{"url": SHOP_URL.format("a\x00")}]},
        {"images": None},
        {},
        {"images": [], "extra": 1},
    ],
    ids=[
        "eleven",
        "repeated-id",
        "id-and-url",
        "neither",
        "both-null",
        "unknown-field",
        "long-url",
        "nul",
        "images-null",
        "images-missing",
        "extra-field",
    ],
)
async def test_limits(api, admin, cloudinary, session_factory, shop, body):
    got = await rejected(api, admin, session_factory, shop["product"], body)

    assert got == (422, "validation_error")


async def test_unknown_product_is_404(api, admin):
    r = await put(api, admin, 999_999, [])

    assert error(r) == (404, "product_not_found")


async def test_works_without_cloudinary(api, admin, session_factory, shop):
    p = shop["product"]

    kept = await put(api, admin, p, [{"id": shop["images"][0]}])
    got = await rejected(api, admin, session_factory, p, {"images": [{"url": NEW}]})

    assert kept.status_code == 200, kept.text
    assert got == (422, "invalid_image_url")


async def test_does_not_touch_product(api, admin, cloudinary, session_factory, shop, reindexed):
    p = shop["product"]
    async with session_factory() as s:
        before = await s.scalar(text("SELECT updated_at FROM products WHERE id = :p"), {"p": p})

    r = await put(api, admin, p, [{"url": NEW}])

    assert r.status_code == 200, r.text
    async with session_factory() as s:
        after = await s.scalar(text("SELECT updated_at FROM products WHERE id = :p"), {"p": p})
    assert after == before
    assert reindexed == []
    assert cloudinary.requests == []
