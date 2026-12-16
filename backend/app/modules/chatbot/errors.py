from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    """Error answered as `{"code": ..., "message": ...}` (the API's common error shape)."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"code": exc.code, "message": exc.message})
