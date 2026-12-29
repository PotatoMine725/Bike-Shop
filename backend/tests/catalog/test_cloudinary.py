"""Cloudinary upload client. Every request goes to `httpx.MockTransport`, never to the network."""

import asyncio
import base64
import logging
import time

import httpx
import pytest

from app.core.config import Settings
from app.modules.catalog.cloudinary import (
    CloudinaryConfig,
    CloudinaryStorage,
    ImageUploadError,
    UploadedImage,
    is_shop_image_url,
    parse_cloudinary_url,
)

FAKE_URL = "cloudinary://test-key:test-secret@test-cloud"
CONFIG = CloudinaryConfig(cloud_name="test-cloud", api_key="test-key", api_secret="test-secret")
BASIC = base64.b64encode(b"test-key:test-secret").decode()
BASE = "https://res.cloudinary.com/test-cloud/image/upload/"
SHOP_URL = BASE + "v1/abc.webp"
OK = {"secure_url": SHOP_URL, "width": 1200, "height": 900, "public_id": "abc"}


def storage_for(handler, **kwargs) -> CloudinaryStorage:
    return CloudinaryStorage(CONFIG, transport=httpx.MockTransport(handler), **kwargs)


def test_parse_url():
    assert parse_cloudinary_url(FAKE_URL) == CONFIG
    assert parse_cloudinary_url("cloudinary://k:a%2Fb@c").api_secret == "a/b"
    assert parse_cloudinary_url(FAKE_URL + "?secure=true") == CONFIG


@pytest.mark.parametrize(
    "value",
    [
        "",
        "abc",
        "https://k:s@c",
        "cloudinary://:s@c",
        "cloudinary://k@c",
        "cloudinary://k:s@",
        "cloudinary://<key>:<secret>@<cloud>",
        "cloudinary://k:s@[",
    ],
)
def test_parse_url_rejects(value):
    assert parse_cloudinary_url(value) is None


def test_repr_hides_credentials():
    for shown in (repr(parse_cloudinary_url(FAKE_URL)), repr(Settings(cloudinary_url=FAKE_URL))):
        assert "test-key" not in shown
        assert "test-secret" not in shown


async def test_upload_request():
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=OK)

    content = b"\x89PNG\r\n\x1a\n\x00binary\xff"
    result = await storage_for(handler).upload(content)

    assert result == UploadedImage(SHOP_URL, 1200, 900)
    [request] = requests
    assert request.method == "POST"
    assert str(request.url) == "https://api.cloudinary.com/v1_1/test-cloud/image/upload"
    assert request.headers["authorization"] == f"Basic {BASIC}"
    body = request.read()
    assert b'name="allowed_formats"\r\n\r\njpg,png,webp\r\n' in body
    assert b'name="file"; filename="upload"' in body
    assert content in body


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(302, headers={"location": "https://evil.com/"}),
        httpx.Response(400, json={"error": {"message": "Invalid image file"}}),
        httpx.Response(401, json={"error": "nope"}),
        httpx.Response(420, text="rate limited"),
        httpx.Response(500),
        httpx.Response(200, text="<html></html>"),
        httpx.Response(200, json=[]),
        httpx.Response(200, json={}),
        httpx.Response(200, json=OK | {"width": "x"}),
        httpx.Response(200, json=OK | {"width": 0}),
        httpx.Response(200, json=OK | {"height": True}),
        httpx.Response(200, json=OK | {"secure_url": "https://evil.com/a.png"}),
        httpx.Response(200, json=OK | {"secure_url": None}),
    ],
)
async def test_bad_answers_fail(response):
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return response

    with pytest.raises(ImageUploadError):
        await storage_for(handler).upload(b"x")
    assert len(requests) == 1


@pytest.mark.parametrize("error", [httpx.ConnectError, httpx.ReadTimeout])
async def test_network_errors_fail(error):
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        raise error("boom", request=request)

    with pytest.raises(ImageUploadError):
        await storage_for(handler).upload(b"x")
    assert len(requests) == 1


async def test_total_time_is_limited():
    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return httpx.Response(200, json=OK)

    started = time.perf_counter()
    with pytest.raises(ImageUploadError):
        await storage_for(handler, timeout_s=0.05).upload(b"x")
    assert time.perf_counter() - started < 0.5


@pytest.mark.parametrize("padding", ["", "x" * 190])  # the second one straddles the 200-char cut
async def test_logs_hide_credentials(caplog, padding):
    message = f"{padding}Invalid api_key test-key test-secret"
    caplog.set_level(logging.DEBUG)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": message}})

    with pytest.raises(ImageUploadError) as raised:
        await storage_for(handler).upload(b"x")

    assert "401" in caplog.text
    for shown in (caplog.text, str(raised.value)):
        assert "test-" not in shown.replace("test-cloud", "")
        assert BASIC not in shown


@pytest.mark.parametrize("path", ["v1/abc.webp", "abc.jpg", "v1/bikes/abc.png", "abc.jpeg"])
def test_shop_image_url(path):
    assert is_shop_image_url(CONFIG, BASE + path)


@pytest.mark.parametrize(
    "url",
    [
        "http://res.cloudinary.com/test-cloud/image/upload/abc.png",
        "https://res.cloudinary.com/other-cloud/image/upload/abc.png",
        "https://res.cloudinary.com.evil.com/test-cloud/image/upload/abc.png",
        "https://res.cloudinary.com@evil.com/test-cloud/image/upload/abc.png",
        "https://res.cloudinary.com/test-cloud/video/upload/abc.png",
        "https://res.cloudinary.com/test-cloud/image/fetch/https://evil.com/a.png",
        BASE + "../abc.png",
        BASE + "abc.png?x=1",
        BASE + "abc.png#x",
        BASE + "a bc.png",
        BASE + "abc.png\n",
        BASE + "abc.svg",
        BASE + "ảnh.png",
        "/placeholder/a.png",
    ],
)
def test_foreign_image_url(url):
    assert not is_shop_image_url(CONFIG, url)
