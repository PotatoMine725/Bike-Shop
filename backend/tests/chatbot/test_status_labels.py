"""CHAT-065: every order status the shop can store has a Vietnamese label for the chatbot."""

from app.modules.chatbot.tools import STATUS_LABELS, status_label
from app.modules.orders.models import ORDER_STATUSES


def test_every_order_status_has_a_label():
    assert set(ORDER_STATUSES) <= set(STATUS_LABELS)


def test_refunding_label():
    assert status_label("refunding") == "Đang hoàn tiền"
