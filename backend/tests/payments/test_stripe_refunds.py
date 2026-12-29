"""Refunds in StripePaymentProvider, with a stand-in for the SDK client: never calls Stripe."""

from types import SimpleNamespace

import pytest
import stripe

from app.modules.payments.provider import PaymentProviderError, Refund
from app.modules.payments.stripe_provider import StripePaymentProvider


def _stripe_refund(**values) -> stripe.Refund:
    fields = {
        "id": "re_test_1",
        "object": "refund",
        "status": "succeeded",
        "amount": 1_150_000,
        "payment_intent": "pi_test_1",
        "metadata": {"order_id": "42", "refund_key": "key-1"},
        **values,
    }
    return stripe.Refund.construct_from(fields, "sk_test_fake")


EXPECTED = Refund(
    id="re_test_1",
    status="succeeded",
    amount=1_150_000,
    payment_intent_id="pi_test_1",
    metadata={"order_id": "42", "refund_key": "key-1"},
)


class _Refunds:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.calls: list[tuple] = []
        self.found = [_stripe_refund()]

    def create(self, params=None, options=None):
        self.calls.append(("create", params, options))
        if self.error is not None:
            raise self.error
        return self.found[0]

    def list(self, params=None, options=None):
        self.calls.append(("list", params))
        if self.error is not None:
            raise self.error
        return SimpleNamespace(data=self.found)


def _provider(refunds: _Refunds) -> StripePaymentProvider:
    client = SimpleNamespace(
        v1=SimpleNamespace(checkout=SimpleNamespace(sessions=None), refunds=refunds)
    )
    return StripePaymentProvider("sk_test_fake", client=client)


async def test_create_refunds_the_whole_payment():
    refunds = _Refunds()

    result = await _provider(refunds).create_refund(
        "pi_test_1", {"order_id": "42", "refund_key": "key-1"}, "key-1"
    )

    # No `amount`: Stripe then refunds everything that was charged.
    assert refunds.calls == [
        (
            "create",
            {
                "payment_intent": "pi_test_1",
                "metadata": {"order_id": "42", "refund_key": "key-1"},
            },
            {"idempotency_key": "key-1"},
        )
    ]
    assert result == EXPECTED


async def test_list_asks_for_one_payment_intent():
    refunds = _Refunds()

    result = await _provider(refunds).list_refunds("pi_test_1")

    assert refunds.calls == [("list", {"payment_intent": "pi_test_1", "limit": 100})]
    assert result == [EXPECTED]


async def test_refund_without_metadata_or_with_an_expanded_intent():
    refunds = _Refunds()
    intent = {"id": "pi_test_1", "object": "payment_intent"}
    refunds.found = [_stripe_refund(metadata=None, payment_intent=intent)]

    [result] = await _provider(refunds).list_refunds("pi_test_1")

    assert (result.payment_intent_id, result.metadata) == ("pi_test_1", {})


@pytest.mark.parametrize(
    ("error", "rejected"),
    [
        (stripe.InvalidRequestError("no", "payment_intent", code="charge_already_refunded"), True),
        (stripe.CardError("no", None, "expired_card"), True),
        (stripe.APIConnectionError("no"), False),
        (stripe.IdempotencyError("no"), False),
        (stripe.RateLimitError("no"), False),
        (stripe.APIError("no"), False),
    ],
)
async def test_only_a_clear_refusal_is_rejected(error, rejected):
    provider = _provider(_Refunds(error))

    with pytest.raises(PaymentProviderError) as create:
        await provider.create_refund("pi_test_1", {}, "key-1")

    assert create.value.rejected is rejected
    assert create.value.code == error.code
    assert create.value.kind == type(error).__name__

    with pytest.raises(PaymentProviderError):
        await provider.list_refunds("pi_test_1")
