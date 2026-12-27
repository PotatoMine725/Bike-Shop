"""Product images of the admin catalog: `/api/admin/uploads` sends a file to Cloudinary."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.modules.auth.router import bearer_scheme
from app.modules.chatbot.errors import ApiError

from .admin_router import Admin
from .admin_schemas import UploadOut
from .cloudinary import CloudinaryStorage, ImageUploadError
from .image_upload import get_image_storage, read_image
from .schemas import error_responses

UPLOAD_FAILED = ApiError(
    502, "upload_failed", "Không tải được ảnh lên. Hãy thử lại hoặc chọn ảnh khác."
)

router = APIRouter(
    prefix="/admin",
    tags=["catalog-admin"],
    dependencies=[Depends(bearer_scheme)],
    responses=error_responses(e401="unauthorized", e403="forbidden"),
)

# The handler reads the form itself, so the docs (and the generated client) learn it from here.
_UPLOAD_FORM = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["file"],
                    "properties": {"file": {"type": "string", "format": "binary"}},
                }
            }
        },
    }
}


@router.post(
    "/uploads",
    status_code=201,
    openapi_extra=_UPLOAD_FORM,
    responses=error_responses(
        e413="file_too_large",
        e415="unsupported_image_type",
        e422="validation_error",
        e502="upload_failed",
        e503="upload_not_configured",
    ),
)
async def upload_image(
    request: Request,
    _: Admin,
    storage: Annotated[CloudinaryStorage, Depends(get_image_storage)],
) -> UploadOut:
    """JPEG, PNG or WebP up to 5 MB. Nothing is saved: put the returned `url` on a product."""
    # No `UploadFile` parameter: FastAPI would read the whole form before checking the role.
    content = await read_image(request)
    try:
        image = await storage.upload(content)
    except ImageUploadError:
        raise UPLOAD_FAILED from None
    return UploadOut(url=image.url, width=image.width, height=image.height)
