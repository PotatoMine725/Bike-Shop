"""What each order mail says, and when there is one."""

from datetime import UTC, datetime

import pytest
from sqlalchemy import text

from app.modules.notifications.order_mail import build_order_mail
from tests.orders.conftest import ADDRESS, insert_order, make_user

EMAIL = "an.nguyen@example.com"
SHOP = "https://shop.example/"
LINK = "https://shop.example/account/orders"


async def _order(factory, **values) -> int:
    user_id = await make_user(factory)
    values = {"status": "paid", "payment_status": "paid", "address": ADDRESS, **values}
    return await insert_order(factory, user_id, contact_email=EMAIL, **values)


async def _sql(factory, statement: str, **params) -> None:
    async with factory() as s:
        await s.execute(text(statement), params)
        await s.commit()


async def _build(factory, order_id: int, kind: str = "order_paid"):
    async with factory() as s:
        return await build_order_mail(s, order_id, kind, SHOP)


async def test_paid_mail(session_factory):
    order_id = await _order(
        session_factory, code="BK2612-0042", discount=100_000, items=[(None, 2)]
    )
    await _sql(session_factory, "UPDATE order_items SET variant_label = 'Size M'")

    mail = await _build(session_factory, order_id)

    assert mail.email.to == EMAIL
    assert mail.email.subject == "Đơn hàng BK2612-0042: đã nhận thanh toán"
    html = mail.email.html
    for part in (
        "BK2612-0042",
        "Xin chào Nguyễn Văn An,",
        "Product",
        "Size M",
        "× 2",
        "2.000 ₫",
        "1.000.000 ₫",  # subtotal
        "100.000 ₫",
        "150.000 ₫",  # shipping
        "1.050.000 ₫",
        "12 Nguyễn Huệ, Phường Sài Gòn, TP. Hồ Chí Minh",
        f'href="{LINK}"',
    ):
        assert part in html, part
    assert ADDRESS["phone"] not in html and "None" not in html
    for part in ("BK2612-0042", "Xin chào Nguyễn Văn An,", LINK):
        assert part in mail.email.text, part


async def test_no_discount_line_without_discount(session_factory):
    order_id = await _order(session_factory, items=[(None, 1)])

    mail = await _build(session_factory, order_id)

    assert "Giảm giá" not in mail.email.html


async def test_shipping_mail_shows_the_address_only(session_factory):
    order_id = await _order(session_factory, status="shipping", items=[(None, 1)])

    mail = await _build(session_factory, order_id, "order_status_changed")

    assert "12 Nguyễn Huệ" in mail.email.html
    assert "Product" not in mail.email.html and "Tổng cộng" not in mail.email.html


@pytest.mark.parametrize(
    ("status", "payment_status", "kind"),
    [("delivered", "paid", "order_status_changed"), ("refunded", "refunded", "order_refunded")],
)
async def test_delivered_and_refunded_have_no_details(
    session_factory, status, payment_status, kind
):
    order_id = await _order(
        session_factory, status=status, payment_status=payment_status, items=[(None, 1)]
    )

    mail = await _build(session_factory, order_id, kind)

    assert "12 Nguyễn Huệ" not in mail.email.html and "Product" not in mail.email.html


async def test_refund_mail_says_how_much(session_factory):
    order_id = await _order(session_factory, status="refunded", payment_status="refunded")

    mail = await _build(session_factory, order_id, "order_refunded")

    for body in (mail.email.html, mail.email.text):
        assert "1.150.000 ₫" in body and "5–10 ngày làm việc" in body


async def test_user_without_email_still_gets_mail(session_factory):
    order_id = await _order(session_factory)
    await _sql(session_factory, "UPDATE users SET email = NULL")

    mail = await _build(session_factory, order_id)

    assert mail.email.to == EMAIL


@pytest.mark.parametrize(
    ("kind", "status", "payment_status", "event"),
    [
        *[
            ("order_paid", status, "paid", "paid")
            for status in ("paid", "processing", "shipping", "delivered", "refunding")
        ],
        ("order_paid", "refunded", "refunded", None),
        ("order_paid", "pending_payment", "pending", None),
        ("order_paid", "cancelled", "cancelled", None),
        ("order_status_changed", "shipping", "paid", "shipping"),
        ("order_status_changed", "delivered", "paid", "delivered"),
        ("order_status_changed", "processing", "paid", None),
        ("order_refunded", "refunded", "refunded", "refunded"),
        ("order_refunded", "refunded", "review", None),
        ("order_refunded", "refunding", "paid", None),
        ("hello", "paid", "paid", None),
    ],
)
async def test_which_mail(session_factory, kind, status, payment_status, event):
    order_id = await _order(session_factory, status=status, payment_status=payment_status)

    mail = await _build(session_factory, order_id, kind)

    if event is None:
        assert mail is None
    else:
        assert mail.key.startswith(f"mail:order:{order_id}:")
        assert mail.key.endswith(f":{event}")


async def test_missing_order(session_factory):
    assert await _build(session_factory, 999_999) is None


async def test_customer_html_is_escaped(session_factory):
    name = "<script>x</script>"
    order_id = await _order(session_factory, address={**ADDRESS, "recipient": name})

    mail = await _build(session_factory, order_id)

    assert "&lt;script&gt;" in mail.email.html and "<script>" not in mail.email.html
    assert name in mail.email.text


async def test_key_changes_when_ids_are_reused(session_factory):
    """A re-created database hands out the same order ids: old Redis keys must not match."""
    order_id = await _order(session_factory, created_at=datetime(2026, 12, 1, tzinfo=UTC))
    first = await _build(session_factory, order_id)
    await _sql(session_factory, "UPDATE orders SET created_at = created_at + interval '1 day'")

    second = await _build(session_factory, order_id)

    assert first.key != second.key
