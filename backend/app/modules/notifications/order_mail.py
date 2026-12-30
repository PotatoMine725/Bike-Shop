"""Which mail an order job stands for, and what it says. The job only names the order and the
kind: everything else is read from the order as it is now."""

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.email_service import Email
from app.modules.notifications.templating import render, vnd
from app.modules.orders.models import Order
from app.modules.orders.repository import OrderRepository

# Money was received for these; `refunding` can still go back to `paid`.
_PAID_STATUSES = ("paid", "processing", "shipping", "delivered", "refunding")

# event: (subject, heading, first sentence)
_TEXTS = {
    "paid": (
        "Đơn hàng {code}: đã nhận thanh toán",
        "Cảm ơn bạn đã đặt hàng",
        "Bike Shop đã nhận thanh toán cho đơn {code}. Chúng tôi sẽ báo bạn khi đơn được giao đi.",
    ),
    "shipping": (
        "Đơn hàng {code}: đang giao",
        "Đơn hàng đang tới bạn",
        "Đơn {code} đang trên đường giao tới bạn. Bạn để ý điện thoại để nhận hàng nhé.",
    ),
    "delivered": (
        "Đơn hàng {code}: đã giao",
        "Đơn hàng đã giao",
        "Đơn {code} đã giao thành công. Cảm ơn bạn đã mua hàng tại Bike Shop.",
    ),
    "refunded": (
        "Đơn hàng {code}: đã hoàn tiền",
        "Đã hoàn tiền",
        "Bike Shop đã hoàn {total} cho đơn {code} về thẻ bạn đã dùng. "
        "Tiền thường về sau 5–10 ngày làm việc, tuỳ ngân hàng.",
    ),
}


@dataclass(frozen=True)
class OrderMail:
    key: str  # one per mail a customer may get: the same key is not sent twice
    email: Email


async def _event(repo: OrderRepository, order: Order, kind: str) -> str | None:
    if kind == "order_paid":
        return "paid" if order.status in _PAID_STATUSES else None
    if kind == "order_status_changed":
        return order.status if order.status in ("shipping", "delivered") else None
    if kind == "order_refunded" and order.status == "refunded":
        # A refund that failed afterwards leaves the payment in `review`.
        payment = await repo.get_payment(order.id)
        return "refunded" if payment and payment.status == "refunded" else None
    return None


async def build_order_mail(
    session: AsyncSession, order_id: int, kind: str, frontend_url: str
) -> OrderMail | None:
    """None when there is nothing to send."""
    repo = OrderRepository(session)
    order = await repo.get_order(order_id)
    if order is None:
        return None
    event = await _event(repo, order, kind)
    if event is None:
        return None

    subject, heading, intro = (
        part.format(code=order.code, total=vnd(order.total)) for part in _TEXTS[event]
    )
    address = order.shipping_address
    context = {
        "heading": heading,
        "intro": intro,
        "recipient": address.get("recipient") or "bạn",
        # Not the phone number: a mistyped address would hand it to a stranger.
        "address": ", ".join(
            address[part] for part in ("line", "ward", "district", "province") if address.get(part)
        ),
        "link": f"{frontend_url.rstrip('/')}/account/orders",
        "order": order,
        "items": await repo.list_items(order_id) if event == "paid" else [],
    }
    return OrderMail(
        key=f"mail:order:{order.id}:{int(order.created_at.timestamp())}:{event}",
        email=Email(
            to=order.contact_email,
            subject=subject,
            html=render(f"order_{event}.html", **context),
            text=render("order.txt", **context),
        ),
    )
