"""Refunds when Stripe refuses, does not answer, or already has one (#67, AC50, AC53, AC54)."""

import pytest

from app.modules.orders.refund_service import RefundService
from app.modules.payments.provider import PaymentProviderError
from tests.payments.conftest import mails  # noqa: F401

from .admin_helpers import admin_api, make_admin  # noqa: F401
from .refund_helpers import (
    TOTAL,
    moves,
    paid_order,
    refund,
    refund_key,
    refund_state,
)

REJECTED = PaymentProviderError("no", kind="InvalidRequestError", rejected=True)
TIMEOUT_ERROR = PaymentProviderError("timed out", kind="APIConnectionError")


@pytest.fixture
async def admin(session_factory) -> str:
    return await make_admin(session_factory)


@pytest.fixture
async def order(admin_api, session_factory, catalog, mails):  # noqa: F811
    paid = await paid_order(admin_api, session_factory, catalog)
    mails.clear()
    return paid


async def _assert_refunded_once(session_factory, catalog, payments, order, mails):  # noqa: F811
    assert (await refund_state(session_factory, order.id))[:2] == ("refunded", "refunded")
    assert await catalog.stock(order.variant) == 5
    assert len([r for r in payments.refunds if r.payment_intent_id == order.intent]) == 1
    assert mails == [(order.id, "order_refunded")]


@pytest.mark.parametrize("status", ["paid", "processing"])
async def test_rejected_refund_goes_back(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    mails,  # noqa: F811
    status,
):
    order = await paid_order(admin_api, session_factory, catalog, status=status)
    payments.fail_refund = REJECTED
    mails.clear()

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (502, "payment_provider_error")
    assert await refund_state(session_factory, order.id) == (
        status,
        "paid",
        None,
        None,
        False,
        False,
    )
    assert (await moves(session_factory, order.id))[-2:] == [
        (status, "refunding"),
        ("refunding", status),
    ]
    assert await catalog.stock(order.variant) == 3
    assert mails == []


@pytest.mark.parametrize("answer", ["failed", "canceled"])
async def test_failed_status_goes_back(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    answer,
):
    payments.refund_status = answer

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (502, "payment_provider_error")
    # The failed refund's id stays, to recognise its events when they arrive late.
    assert await refund_state(session_factory, order.id) == (
        "paid",
        "paid",
        None,
        "re_test_fake_1",
        False,
        False,
    )
    assert await catalog.stock(order.variant) == 3


async def test_new_attempt_after_a_failed_one(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    payments.refund_status = "failed"
    await refund(admin_api, admin, order.id)
    payments.refund_status = "succeeded"

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    first, second = (request[2] for request in payments.refund_requests)
    assert first != second
    assert r.json()["payment"]["stripe_refund_id"] == "re_test_fake_2"
    assert await catalog.stock(order.variant) == 5


@pytest.mark.parametrize("failing", ["create", "list"])
async def test_timeout_keeps_refunding(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    failing,
):
    if failing == "create":
        payments.fail_refund = TIMEOUT_ERROR
    else:
        payments.error = TIMEOUT_ERROR

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (502, "payment_provider_error")
    assert await refund_state(session_factory, order.id) == (
        "refunding",
        "paid",
        None,
        None,
        True,
        False,
    )
    assert await catalog.stock(order.variant) == 3


async def test_retry_adopts_existing_refund(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    payments.lose_answer = True
    assert (await refund(admin_api, admin, order.id)).status_code == 502

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert payments.listed == [order.intent] * 2
    assert len(payments.refund_requests) == 1
    await _assert_refunded_once(session_factory, catalog, payments, order, mails)


async def test_retry_after_request_never_reached_stripe(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    payments.fail_refund = TIMEOUT_ERROR
    assert (await refund(admin_api, admin, order.id)).status_code == 502
    payments.fail_refund = None

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    first, second = (request[2] for request in payments.refund_requests)
    assert first == second
    await _assert_refunded_once(session_factory, catalog, payments, order, mails)


async def test_retry_after_the_process_died(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    async with session_factory() as s:
        attempt = await RefundService(s).start(order.id, admin)  # and nothing after it

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert [request[2] for request in payments.refund_requests] == [attempt.key]
    await _assert_refunded_once(session_factory, catalog, payments, order, mails)


async def test_refunding_with_a_refund_id_cannot_be_clicked_again(
    admin_api,  # noqa: F811
    session_factory,
    payments,
    admin,
    order,
):
    payments.refund_status = "pending"
    assert (await refund(admin_api, admin, order.id)).status_code == 200

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (409, "order_not_refundable")
    assert len(payments.listed) == 1


async def test_retry_after_failed_attempt_with_lost_webhook(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
):
    payments.fail_refund = TIMEOUT_ERROR
    await refund(admin_api, admin, order.id)
    key = await refund_key(session_factory, order.id)
    payments.add_refund(order.intent, status="failed", metadata={"refund_key": key})
    payments.fail_refund = None

    r = await refund(admin_api, admin, order.id)

    assert (r.status_code, r.json()["code"]) == (502, "payment_provider_error")
    assert len(payments.refund_requests) == 1  # Stripe would replay the old answer
    assert await refund_state(session_factory, order.id) == (
        "paid",
        "paid",
        None,
        "re_test_fake_1",
        False,
        False,
    )
    assert await catalog.stock(order.variant) == 3


async def test_already_refunded_is_adopted(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    calls: list[int] = []

    async def refunded_on_the_dashboard_meanwhile() -> None:
        calls.append(1)
        if len(calls) == 2:  # between our list and our create
            payments.add_refund(order.intent)

    payments.during_call = refunded_on_the_dashboard_meanwhile

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert payments.listed == [order.intent] * 2
    await _assert_refunded_once(session_factory, catalog, payments, order, mails)


async def test_already_refunded_but_not_listed_keeps_refunding(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
):
    payments.fail_refund = PaymentProviderError(
        "no", kind="InvalidRequestError", code="charge_already_refunded", rejected=True
    )

    r = await refund(admin_api, admin, order.id)

    # The money may be gone: the order must not go back to being shippable.
    assert (r.status_code, r.json()["code"]) == (502, "payment_provider_error")
    assert (await refund_state(session_factory, order.id))[0] == "refunding"
    assert await catalog.stock(order.variant) == 3


async def test_full_dashboard_refund_is_adopted(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    payments.add_refund(order.intent)

    r = await refund(admin_api, admin, order.id)

    assert r.status_code == 200, r.text
    assert payments.refund_requests == []
    await _assert_refunded_once(session_factory, catalog, payments, order, mails)


async def test_partial_dashboard_refund_blocks(
    admin_api,  # noqa: F811
    session_factory,
    catalog,
    payments,
    admin,
    order,
    mails,  # noqa: F811
):
    payments.add_refund(order.intent, amount=TOTAL - 100_000)

    r = await refund(admin_api, admin, order.id)

    # Creating a refund without `amount` would pay back the rest.
    assert (r.status_code, r.json()["code"]) == (409, "order_not_refundable")
    assert payments.refund_requests == []
    assert await refund_state(session_factory, order.id) == (
        "paid",
        "review",
        "refund_mismatch",
        None,
        False,
        False,
    )
    assert await catalog.stock(order.variant) == 3
    assert mails == []
