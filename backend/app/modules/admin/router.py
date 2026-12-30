"""`/api/admin/stats`: the figures of the admin dashboard (#194). Needs the admin role."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.admin.schemas import StatsOut
from app.modules.admin.service import StatsService
from app.modules.auth.deps import require_role
from app.modules.auth.models import ADMIN_ROLE
from app.modules.chatbot.errors import ApiError
from app.modules.orders.router import error_responses

router = APIRouter(prefix="/admin", tags=["admin stats"])

AdminId = Annotated[str, Depends(require_role(ADMIN_ROLE))]
Session = Annotated[AsyncSession, Depends(get_session)]


@router.get(
    "/stats",
    responses=error_responses(e401="unauthorized", e403="forbidden", e422="validation_error"),
)
async def get_stats(
    _: AdminId,
    session: Session,
    date_from: Annotated[date, Query(alias="from")],  # `from` is a Python keyword
    date_to: Annotated[date, Query(alias="to")],
) -> StatsOut:
    """`from` and `to` are days in Vietnam time, both included, on the day an order was placed."""
    if date_from > date_to:
        raise ApiError(422, "validation_error", "from phải trước hoặc trùng to.")
    return await StatsService(session).get(date_from, date_to)
