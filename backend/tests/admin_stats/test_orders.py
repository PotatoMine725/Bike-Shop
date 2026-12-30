"""Order counts and revenue of `GET /api/admin/stats`."""

from app.modules.orders.models import ORDER_STATUSES


async def test_counts_and_revenue_by_status(order, stats):
    # One digit of the revenue per status, so a wrongly counted status shows.
    for n, status in enumerate(ORDER_STATUSES):
        await order(status, subtotal=10**n * 1_000, shipping_fee=0)

    body = await stats()

    assert body["orders_by_status"] == dict.fromkeys(ORDER_STATUSES, 1)
    assert body["total_orders"] == 8
    assert body["revenue"] == 11_110_000


async def test_revenue_is_what_customers_paid(order, stats):
    await order(subtotal=1_000_000, discount=100_000, shipping_fee=150_000)

    assert (await stats())["revenue"] == 1_050_000


async def test_orders_needing_review_are_not_revenue(order, stats):
    await order("pending_payment", payment_status="review")
    await order("cancelled", payment_status="review")

    body = await stats()

    assert body["revenue"] == 0
    assert body["total_orders"] == 2


async def test_days_are_vietnam_days_and_inclusive(order, stats):
    times = (
        "2026-12-29T23:59:59+07:00",
        "2026-12-30T00:00:00+07:00",
        "2026-12-31T23:59:59+07:00",
        "2027-01-01T00:00:00+07:00",
    )
    for n, at in enumerate(times):
        await order(at=at, subtotal=10**n * 1_000, shipping_fee=0)

    assert (await stats(**{"from": "2026-12-30", "to": "2026-12-31"}))["revenue"] == 110_000
    assert (await stats())["revenue"] == 10_000


async def test_no_orders(stats):
    body = await stats()

    assert body["revenue"] == 0
    assert body["total_orders"] == 0
    assert body["orders_by_status"] == dict.fromkeys(ORDER_STATUSES, 0)


async def test_widest_range(order, stats):
    await order()

    body = await stats(**{"from": "0001-01-01", "to": "9999-12-31"})

    assert body["total_orders"] == 1
