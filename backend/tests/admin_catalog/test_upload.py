"""`POST /api/admin/uploads`. Cloudinary is a fake behind `httpx.MockTransport`."""

import logging

import httpx
import pytest

from app.core.config import get_settings
from app.main import app

from .conftest import SHOP_URL, TEST_CLOUDINARY_URL, auth, make_user
from .helpers import error

UPLOADS = "/api/admin/uploads"
MB5 = 5 * 1024 * 1024
JPEG = b"\xff\xd8\xff\xe0jpeg-body"
PNG = b"\x89PNG\r\n\x1a\npng-body"
WEBP = b"RIFF\x10\x00\x00\x00WEBPVP8 body"
MULTIPART = {"content-type": "multipart/form-data; boundary=b"}
HEAD = (
    b'--b\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n'
    b"Content-Type: image/png\r\n\r\n"
)
TAIL = b"\r\n--b--\r\n"


def png(size: int) -> bytes:
    return PNG + b"0" * (size - len(PNG))


async def upload(api, headers, content: bytes = PNG, name="a.png", mime="image/png"):
    return await api.post(UPLOADS, files={"file": (name, content, mime)}, headers=headers)


class Stream:
    """A multipart body sent chunk by chunk; `sent` counts what the server pulled."""

    def __init__(self, file_size: int, chunk: int = 64 * 1024) -> None:
        self.file_size, self.chunk, self.sent = file_size, chunk, 0

    async def __aiter__(self):
        content = png(self.file_size)
        body = [HEAD, *(content[i : i + self.chunk] for i in range(0, len(content), self.chunk))]
        for piece in [*body, TAIL]:
            self.sent += len(piece)
            yield piece


@pytest.mark.parametrize("content", [JPEG, PNG, WEBP], ids=["jpeg", "png", "webp"])
async def test_accepts_jpeg_png_webp(api, admin, cloudinary, content):
    r = await upload(api, admin, content)

    assert r.status_code == 201, r.text
    assert r.json() == {"url": SHOP_URL.format("abc"), "width": 1200, "height": 900}
    [request] = cloudinary.requests
    assert content in request.read()


async def test_name_and_content_type_are_not_trusted(api, admin, cloudinary):
    r = await upload(api, admin, PNG, name="a.txt", mime="text/plain")

    assert r.status_code == 201, r.text


@pytest.mark.parametrize(
    "content",
    [
        b'<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        b"<!DOCTYPE html><script>alert(1)</script>",
        b"GIF89a-body",
        b"RIFF\x10\x00\x00\x00WAVEfmt ",
        b"\x89PNG",
    ],
    ids=["svg", "html", "gif", "wave", "cut-png"],
)
async def test_rejects_other_content(api, admin, cloudinary, content):
    r = await upload(api, admin, content)

    assert error(r) == (415, "unsupported_image_type")
    assert r.json()["message"] == "Chỉ nhận ảnh JPEG, PNG hoặc WebP."
    assert cloudinary.requests == []


FILE = ("a.png", PNG, "image/png")


@pytest.mark.parametrize(
    "request_args",
    [
        {"files": {"file": ("a.png", b"", "image/png")}},
        {},
        {"json": {"file": "abc"}},
        {"data": {"file": "abc"}},
        {"files": {"image": FILE}},
        {"files": {"file": (None, "text")}},
        {"files": [("file", FILE), ("file", FILE)]},
        {"files": {"file": FILE}, "data": {"alt": "x"}},
        {"content": HEAD + PNG + TAIL, "headers": {"content-type": "multipart/form-data"}},
        {"content": b"not a form", "headers": MULTIPART},
    ],
    ids=[
        "empty-file",
        "no-body",
        "json",
        "urlencoded",
        "wrong-name",
        "text-field",
        "two-files",
        "extra-field",
        "no-boundary",
        "broken",
    ],
)
async def test_bad_form_is_422(api, admin, cloudinary, request_args):
    headers = admin | request_args.get("headers", {})

    r = await api.post(UPLOADS, **request_args | {"headers": headers})

    assert error(r) == (422, "validation_error")
    assert r.json()["message"].startswith("file: ")
    assert cloudinary.requests == []


async def test_truncated_body_is_422(api, admin, cloudinary):
    """The connection broke in the middle of the file: nothing half-sent is uploaded."""
    body = HEAD + png(1000)[:500]

    r = await api.post(UPLOADS, content=body, headers=admin | MULTIPART)

    assert error(r) == (422, "validation_error")
    assert cloudinary.requests == []


async def test_exactly_5_mb_is_accepted(api, admin, cloudinary):
    r = await upload(api, admin, png(MB5))

    assert r.status_code == 201, r.text


async def test_one_byte_more_is_413(api, admin, cloudinary):
    r = await upload(api, admin, png(MB5 + 1))

    assert error(r) == (413, "file_too_large")
    assert r.json()["message"] == "Ảnh vượt quá 5 MB."
    assert cloudinary.requests == []


@pytest.mark.parametrize("length", [{}, {"content-length": "10"}], ids=["missing", "understated"])
async def test_size_is_counted_not_trusted(api, admin, cloudinary, length):
    r = await api.post(UPLOADS, content=Stream(MB5 + 1), headers=admin | MULTIPART | length)

    assert error(r) == (413, "file_too_large")
    assert cloudinary.requests == []


async def test_huge_body_is_not_read_to_the_end(api, admin, cloudinary):
    body = Stream(50 * 1024 * 1024)

    r = await api.post(UPLOADS, content=body, headers=admin | MULTIPART)

    assert error(r) == (413, "file_too_large")
    assert body.sent < 6 * 1024 * 1024
    assert cloudinary.requests == []


async def test_declared_oversize_reads_nothing(api, admin, cloudinary):
    body = Stream(10)

    r = await api.post(
        UPLOADS, content=body, headers=admin | MULTIPART | {"content-length": str(10 * MB5)}
    )

    assert error(r) == (413, "file_too_large")
    assert body.sent == 0


@pytest.mark.parametrize("configured", [True, False])
async def test_no_permission_reads_nothing(api, session_factory, request, configured):
    fake = request.getfixturevalue("cloudinary") if configured else None
    customer = auth(await make_user(session_factory))
    for headers, expected in (({}, (401, "unauthorized")), (customer, (403, "forbidden"))):
        body = Stream(10)

        r = await api.post(UPLOADS, content=body, headers=headers | MULTIPART)

        assert error(r) == expected
        assert body.sent == 0
    assert fake is None or fake.requests == []


@pytest.mark.parametrize("url", ["", "cloudinary://<api_key>:<api_secret>@<cloud_name>"])
async def test_not_configured_is_503(api, admin, set_cloudinary_url, url):
    set_cloudinary_url(url)
    body = Stream(10)

    r = await api.post(UPLOADS, content=body, headers=admin | MULTIPART)

    assert error(r) == (503, "upload_not_configured")
    assert r.json()["message"] == "Chức năng tải ảnh chưa sẵn sàng."
    assert body.sent == 0
    assert (await api.get("/api/admin/products", headers=admin)).status_code == 200


async def test_configured_url_builds_a_real_client(api, admin, set_cloudinary_url):
    """Without the fake: the setting reaches the client, which rejects the content first."""
    set_cloudinary_url(TEST_CLOUDINARY_URL)

    r = await upload(api, admin, b"GIF89a")

    assert error(r) == (415, "unsupported_image_type")


def _timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow", request=request)


@pytest.mark.parametrize(
    "answer",
    [
        lambda r: httpx.Response(400, json={"error": {"message": "Image too large"}}),
        lambda r: httpx.Response(401, json={"error": {"message": "Bad api_key test-key"}}),
        lambda r: httpx.Response(500),
        _timeout,
    ],
    ids=["400", "401", "500", "timeout"],
)
async def test_rejected_by_cloudinary_is_502(api, admin, cloudinary, caplog, answer):
    cloudinary.answer = answer
    caplog.set_level(logging.DEBUG)

    r = await upload(api, admin)

    assert error(r) == (502, "upload_failed")
    assert r.json()["message"] == "Không tải được ảnh lên. Hãy thử lại hoặc chọn ảnh khác."
    for shown in (r.text, caplog.text):
        assert "test-key" not in shown
        assert "test-secret" not in shown


async def test_tests_ignore_the_real_key(api, admin, monkeypatch):
    """A real key in the environment must not make a test reach the network."""
    monkeypatch.setenv("CLOUDINARY_URL", TEST_CLOUDINARY_URL)
    get_settings.cache_clear()
    try:
        assert get_settings().cloudinary_url == TEST_CLOUDINARY_URL
        assert app.dependency_overrides[get_settings]().cloudinary_url == ""

        r = await upload(api, admin)

        assert error(r) == (503, "upload_not_configured")
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
