"""The shared mail templates: order wording stays with the order mails."""

import pytest
from jinja2 import TemplateRuntimeError

from app.modules.notifications.templating import render

CONTEXT = {"heading": "H", "intro": "I", "recipient": "R", "link": "L"}


@pytest.mark.parametrize("name", ["order_delivered.html", "order_refunded.html", "order.txt"])
def test_order_mails_keep_their_wording(name):
    body = render(name, **CONTEXT)

    assert "Xem đơn hàng" in body
    assert "Nếu bạn không đặt đơn này, hãy bỏ qua thư." in body


@pytest.mark.parametrize("name", ["base.html", "base.txt"])
def test_base_needs_its_own_wording(name):
    with pytest.raises(TemplateRuntimeError, match="Required block"):
        render(name, **CONTEXT)
