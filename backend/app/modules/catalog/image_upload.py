"""Reads the one image of an upload request, and provides the Cloudinary client that takes it."""

from typing import Annotated

from fastapi import Depends, Request
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException

from app.core.config import Settings, get_settings
from app.modules.chatbot.errors import ApiError

from .cloudinary import CloudinaryConfig, CloudinaryStorage, parse_cloudinary_url

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_FORM_OVERHEAD = 64 * 1024  # boundary and part headers around the file

UPLOAD_NOT_CONFIGURED = ApiError(503, "upload_not_configured", "Chức năng tải ảnh chưa sẵn sàng.")
FILE_TOO_LARGE = ApiError(413, "file_too_large", "Ảnh vượt quá 5 MB.")
UNSUPPORTED_IMAGE_TYPE = ApiError(
    415, "unsupported_image_type", "Chỉ nhận ảnh JPEG, PNG hoặc WebP."
)


def _invalid_form(reason: str) -> ApiError:
    return ApiError(422, "validation_error", f"file: {reason}")


def is_supported_image(content: bytes) -> bool:
    """JPEG, PNG or WebP by the first bytes; the file name and Content-Type prove nothing."""
    return content.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")) or (
        content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    )


async def read_image(request: Request) -> bytes:
    """The `file` of a multipart form. Counts what arrives and stops as soon as it is too much:
    Content-Length can be missing or wrong."""
    limit = MAX_IMAGE_BYTES + MAX_FORM_OVERHEAD
    declared = request.headers.get("content-length", "")
    if declared.isdecimal() and int(declared) > limit:
        raise FILE_TOO_LARGE
    received = 0

    async def counted():
        nonlocal received
        message = await request.receive()
        received += len(message.get("body", b""))
        if received > limit:
            raise FILE_TOO_LARGE
        return message

    try:
        async with Request(request.scope, counted).form(max_files=1, max_fields=0) as form:
            file = form.get("file")
            if not isinstance(file, UploadFile):
                raise _invalid_form("send a multipart form with one file in this field")
            if file.size > MAX_IMAGE_BYTES:
                raise FILE_TOO_LARGE
            content = await file.read()
    except HTTPException:  # how Starlette reports a broken form, or too many parts
        raise _invalid_form("send a multipart form with one file and nothing else") from None
    if not content:
        raise _invalid_form("the file is empty")
    if not is_supported_image(content):
        raise UNSUPPORTED_IMAGE_TYPE
    return content


def get_cloudinary_config(
    settings: Annotated[Settings, Depends(get_settings)],
) -> CloudinaryConfig | None:
    return parse_cloudinary_url(settings.cloudinary_url)


def get_image_storage(
    config: Annotated[CloudinaryConfig | None, Depends(get_cloudinary_config)],
) -> CloudinaryStorage:
    if config is None:
        raise UPLOAD_NOT_CONFIGURED
    return CloudinaryStorage(config)
