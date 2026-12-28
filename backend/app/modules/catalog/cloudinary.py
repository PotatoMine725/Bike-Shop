"""The only place that knows about Cloudinary: configuration, upload, and which URLs are ours."""

import asyncio
import logging
import re
from dataclasses import dataclass, field
from urllib.parse import unquote, urlsplit

import httpx

TIMEOUT_S = 10

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class CloudinaryConfig:
    cloud_name: str
    api_key: str = field(repr=False)
    api_secret: str = field(repr=False)


@dataclass(frozen=True)
class UploadedImage:
    url: str
    width: int
    height: int


class ImageUploadError(Exception):
    """The upload failed. Its text never holds a credential."""


def parse_cloudinary_url(value: str) -> CloudinaryConfig | None:
    """`cloudinary://<key>:<secret>@<cloud>`; None when empty or malformed."""
    try:
        parts = urlsplit(value.strip())
    except ValueError:
        return None
    userinfo, _, cloud_name = parts.netloc.rpartition("@")
    key, _, secret = userinfo.partition(":")
    if (
        parts.scheme != "cloudinary"
        or not re.fullmatch(r"[\w-]+", cloud_name, re.ASCII)
        or not key
        or not secret
        or set("<>") & set(userinfo)  # the documented placeholder, copied as is
    ):
        return None
    return CloudinaryConfig(cloud_name, unquote(key), unquote(secret))


def is_shop_image_url(config: CloudinaryConfig, url: str) -> bool:
    pattern = (
        rf"https://res\.cloudinary\.com/{re.escape(config.cloud_name)}/image/upload/"
        r"(v\d+/)?[\w-]+(/[\w-]+)*\.(jpg|jpeg|png|webp)"
    )
    return re.fullmatch(pattern, url, re.ASCII) is not None


class CloudinaryStorage:
    def __init__(
        self,
        config: CloudinaryConfig,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        timeout_s: float = TIMEOUT_S,
    ) -> None:
        self._config = config
        self._transport = transport
        self._timeout_s = timeout_s

    async def upload(self, content: bytes) -> UploadedImage:
        try:
            # httpx times each connect/read/write separately; this bounds the whole call.
            async with asyncio.timeout(self._timeout_s):
                response = await self._post(content)
        except (TimeoutError, httpx.HTTPError) as exc:
            logger.warning("Cloudinary upload failed: %s", type(exc).__name__)
            raise ImageUploadError("Cloudinary could not be reached") from None
        if response.status_code != 200:
            logger.warning(
                "Cloudinary upload failed: HTTP %s %s",
                response.status_code,
                self._error_message(response),
            )
            raise ImageUploadError(f"Cloudinary answered HTTP {response.status_code}")
        image = self._read_image(response)
        if image is None:
            logger.warning("Cloudinary upload failed: unexpected response body")
            raise ImageUploadError("Cloudinary sent an unexpected response")
        return image

    async def _post(self, content: bytes) -> httpx.Response:
        async with httpx.AsyncClient(transport=self._transport, timeout=self._timeout_s) as client:
            # Credentials go in the header: httpx logs request URLs.
            return await client.post(
                f"https://api.cloudinary.com/v1_1/{self._config.cloud_name}/image/upload",
                auth=(self._config.api_key, self._config.api_secret),
                files={"file": ("upload", content)},
                data={"allowed_formats": "jpg,png,webp"},
            )

    def _error_message(self, response: httpx.Response) -> str:
        try:
            message = str(response.json()["error"]["message"])
        except (ValueError, KeyError, TypeError):
            return ""
        # Mask before cutting, so the cut cannot leave half a credential behind.
        for credential in (self._config.api_key, self._config.api_secret):
            message = message.replace(credential, "***")
        return message[:200]

    def _read_image(self, response: httpx.Response) -> UploadedImage | None:
        try:
            body = response.json()
            url, width, height = body["secure_url"], body["width"], body["height"]
        except (ValueError, KeyError, TypeError):
            return None
        if not all(type(size) is int and size > 0 for size in (width, height)):
            return None
        if not isinstance(url, str) or not is_shop_image_url(self._config, url):
            return None
        return UploadedImage(url, width, height)
