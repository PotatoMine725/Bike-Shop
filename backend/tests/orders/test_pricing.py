"""AC6: shipping fee and minimum total, on the pure pricing function."""

import pytest

from app.modules.chatbot.errors import ApiError
from app.modules.orders.pricing import OrderAmounts, PricedLine, price_order, variant_label
from app.modules.orders.service import _check_lines


def _line(price: int, quantity: int = 1, product_type: str = "bike") -> PricedLine:
    return PricedLine(unit_price=price, quantity=quantity, product_type=product_type)


def test_subtotal_is_sum_of_lines():
    amounts = price_order([_line(1_000_000, 2), _line(300_000, 3, "part")])
    assert amounts == OrderAmounts(
        subtotal=2_900_000, discount=0, shipping_fee=150_000, total=3_050_000
    )


def test_bike_below_free_threshold_pays_bike_fee():
    assert price_order([_line(4_999_999)]).shipping_fee == 150_000


def test_parts_and_accessories_pay_small_fee():
    amounts = price_order([_line(2_000_000, 1, "part"), _line(990_000, 1, "accessory")])
    assert amounts.shipping_fee == 30_000
    assert amounts.total == 3_020_000


@pytest.mark.parametrize("product_type", ["bike", "part", "accessory"])
def test_free_shipping_from_five_million(product_type):
    amounts = price_order([_line(5_000_000, 1, product_type)])
    assert amounts.shipping_fee == 0
    assert amounts.total == 5_000_000


def test_threshold_uses_subtotal_before_discount():
    amounts = price_order([_line(5_000_000)], discount=1_000_000)
    assert amounts == OrderAmounts(
        subtotal=5_000_000, discount=1_000_000, shipping_fee=0, total=4_000_000
    )


def test_total_below_minimum_rejected():
    # Free shipping, and a discount leaves 19.999đ: only possible once coupons exist.
    with pytest.raises(ApiError) as e:
        price_order([_line(5_000_000)], discount=4_980_001)
    assert e.value.status == 409 and e.value.code == "order_total_too_low"


def test_total_at_minimum_accepted():
    assert price_order([_line(5_000_000)], discount=4_980_000).total == 20_000


@pytest.mark.parametrize(
    ("attributes", "label"),
    [
        ({"color": "Xám", "size": "M"}, "M / Xám"),
        ({"wheel": "700c", "size": "S", "color": "Đen", "bar": "flat"}, "S / Đen / flat / 700c"),
        ({"color": "Đỏ"}, "Đỏ"),
        ({"speed": 11}, "11"),
        ({}, ""),
    ],
)
def test_variant_label(attributes, label):
    assert variant_label(attributes) == label


def test_missing_variant_message_names_no_product():
    with pytest.raises(ApiError) as error:
        _check_lines([(1, 1)], {})
    assert error.value.code == "product_unavailable"
    assert error.value.message == "Một sản phẩm trong giỏ đã ngừng bán."
