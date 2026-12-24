"""StripePaymentProvider with a stand-in for the SDK client: never calls Stripe."""

from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
import stripe

from app.modules.payments.provider import CheckoutRequest, PaymentProviderError
from app.modules.payments.stripe_provider import StripePaymentProvider, build_session_params

EXPIRES = datetime(2026, 12, 26, 3, 45, tzinfo=UTC)
REQUEST = CheckoutRequest(
    order_id=42,
    order_code="BK2612-0042",
    amount=38_650_000,
    description="Aerion R7 Carbon (S / Đen) x 1",
    customer_email="an.nguyen@example.com",
    expires_at=EXPIRES,
    success_url="http://shop.test/checkout/success?code=BK2612-0042",
    cancel_url="http://shop.test/checkout/cancel?code=BK2612-0042",
    idempotency_key="5f0c8f6e-3b3a-4a59-9f43-1c8f0b0e7a11",
)


def test_session_params():
    params = build_session_params(REQUEST)

    assert params == {
        "mode": "payment",
        "line_items": [
            {
                "quantity": 1,
                "price_data": {
                    "currency": "vnd",
                    "unit_amount": 38_650_000,
                    "product_data": {
                        "name": "Đơn hàng BK2612-0042",
                        "description": "Aerion R7 Carbon (S / Đen) x 1",
                    },
                },
            }
        ],
        "allowed_payment_method_types": ["card"],
        "customer_email": "an.nguyen@example.com",
        "client_reference_id": "BK2612-0042",
        "metadata": {"order_id": "42", "order_code": "BK2612-0042"},
        "payment_intent_data": {"metadata": {"order_id": "42", "order_code": "BK2612-0042"}},
        "expires_at": int(EXPIRES.timestamp()),
        "success_url": "http://shop.test/checkout/success?code=BK2612-0042",
        "cancel_url": "http://shop.test/checkout/cancel?code=BK2612-0042",
        "locale": "vi",
        "adaptive_pricing": {"enabled": False},
    }
    # Rejected with a 400 since API version 2026-09-30.
    assert "payment_method_types" not in params


def test_description_is_cut_to_250_characters():
    params = build_session_params(CheckoutRequest(**{**REQUEST.__dict__, "description": "x" * 300}))
    assert len(params["line_items"][0]["price_data"]["product_data"]["description"]) == 250


class _Sessions:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.calls: list[tuple] = []

    def _answer(self, *call):
        self.calls.append(call)
        if self.error is not None:
            raise self.error
        return SimpleNamespace(
            id="cs_test_1",
            url="https://checkout.stripe.com/c/pay/cs_test_1",
            status="expired" if call[0] == "expire" else "open",
            payment_status="unpaid",
            amount_total=38_650_000,
            currency="vnd",
            payment_intent=None,
        )

    def create(self, params=None, options=None):
        return self._answer("create", params, options)

    def retrieve(self, session_id, /, params=None, options=None):
        return self._answer("retrieve", session_id)

    def expire(self, session_id, /, params=None, options=None):
        return self._answer("expire", session_id)


def _provider(sessions: _Sessions) -> StripePaymentProvider:
    client = SimpleNamespace(v1=SimpleNamespace(checkout=SimpleNamespace(sessions=sessions)))
    return StripePaymentProvider("sk_test_x", client=client)


async def test_create_session_sends_params_and_idempotency_key():
    sessions = _Sessions()

    session = await _provider(sessions).create_session(REQUEST)

    assert sessions.calls == [
        (
            "create",
            build_session_params(REQUEST),
            {"idempotency_key": "5f0c8f6e-3b3a-4a59-9f43-1c8f0b0e7a11"},
        )
    ]
    assert session.id == "cs_test_1"
    assert session.url == "https://checkout.stripe.com/c/pay/cs_test_1"
    assert (session.status, session.amount_total, session.currency) == ("open", 38_650_000, "vnd")


async def test_retrieve_and_expire_session():
    sessions = _Sessions()
    provider = _provider(sessions)

    assert (await provider.retrieve_session("cs_test_1")).status == "open"
    assert (await provider.expire_session("cs_test_1")).status == "expired"
    assert sessions.calls == [("retrieve", "cs_test_1"), ("expire", "cs_test_1")]


@pytest.mark.parametrize(
    "error",
    [
        stripe.InvalidRequestError("bad param", param="line_items"),
        stripe.AuthenticationError("bad key"),
        stripe.APIConnectionError("timed out"),  # what the SDK raises once retries run out
    ],
)
async def test_sdk_errors_become_provider_errors(error):
    with pytest.raises(PaymentProviderError):
        await _provider(_Sessions(error)).create_session(REQUEST)


@pytest.mark.parametrize(
    "extra, order_id",
    [({"metadata": {"order_id": "42"}}, "42"), ({"metadata": {}}, None), ({}, None)],
    ids=["ours", "no order_id", "no metadata"],
)
async def test_retrieved_session_carries_the_order_id(extra, order_id):
    """Read from a real StripeObject, which is not a dict."""
    obj = stripe.checkout.Session.construct_from(
        {
            "id": "cs_test_1",
            "object": "checkout.session",
            "url": None,
            "status": "complete",
            "payment_status": "paid",
            "amount_total": 38_650_000,
            "currency": "vnd",
            "payment_intent": "pi_test_1",
            **extra,
        },
        "sk_test_x",
    )
    sessions = _Sessions()
    sessions.retrieve = lambda session_id: obj

    session = await _provider(sessions).retrieve_session("cs_test_1")

    assert session.order_id == order_id


async def test_provider_error_keeps_kind_and_request_id():
    error = stripe.InvalidRequestError("Invalid email: an.nguyen@example.com", param="x")
    error.request_id = "req_123"

    with pytest.raises(PaymentProviderError) as raised:
        await _provider(_Sessions(error)).create_session(REQUEST)

    assert (raised.value.kind, raised.value.request_id) == ("InvalidRequestError", "req_123")
    assert raised.value.__cause__ is error


def test_real_client_retries_twice_with_ten_second_timeout(monkeypatch):
    provider = StripePaymentProvider("sk_test_x")
    assert provider.max_network_retries == 2
    assert provider.timeout_s == 10

    # The client actually built gets those values.
    built: dict = {}

    def fake_http_client(**kwargs):
        built["http"] = kwargs
        return "http-client"

    def fake_stripe_client(api_key, **kwargs):
        built["client"] = (api_key, kwargs)
        return SimpleNamespace(v1=SimpleNamespace(checkout=SimpleNamespace(sessions=None)))

    monkeypatch.setattr(stripe, "RequestsClient", fake_http_client)
    monkeypatch.setattr(stripe, "StripeClient", fake_stripe_client)

    StripePaymentProvider("sk_test_x")

    assert built["http"] == {"timeout": 10}
    assert built["client"] == (
        "sk_test_x",
        {"max_network_retries": 2, "http_client": "http-client"},
    )
