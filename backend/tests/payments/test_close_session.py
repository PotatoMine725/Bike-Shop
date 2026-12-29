"""`close_session` leaves a Checkout Session that can no longer be paid, or says why not (#65)."""

import pytest

from app.modules.payments.provider import (
    PaidSession,
    PaymentProviderError,
    close_session,
    paid_session,
)

from .fake import FakePaymentProvider


@pytest.fixture
def fake() -> FakePaymentProvider:
    fake = FakePaymentProvider()
    fake.open_session("cs_1", order_id=42, amount=1_150_000)
    return fake


async def test_open_session_is_expired(fake):
    session = await close_session(fake, "cs_1")

    assert session.status == "expired"
    assert fake.expired == ["cs_1"]


@pytest.mark.parametrize("status", ["expired", "complete"])
async def test_closed_session_is_left_as_it_is(fake, status):
    if status == "complete":
        fake.pay("cs_1")
    else:
        await fake.expire_session("cs_1")
        fake.expired.clear()

    session = await close_session(fake, "cs_1")

    assert session.status == status
    assert fake.expired == []


async def test_paid_just_before_expiry_is_reported(fake):
    async def pay(session_id: str) -> None:
        fake.pay(session_id)

    fake.before_expire = pay

    session = await close_session(fake, "cs_1")

    assert (session.status, session.payment_status) == ("complete", "paid")


async def test_failed_expiry_of_a_still_open_session_raises(fake):
    async def fail(_session_id: str) -> None:
        raise PaymentProviderError("timed out")

    fake.before_expire = fail

    with pytest.raises(PaymentProviderError):
        await close_session(fake, "cs_1")

    assert fake.sessions["cs_1"].status == "open"


async def test_unanswered_retrieve_raises(fake):
    fake.broken = {"cs_1"}

    with pytest.raises(PaymentProviderError):
        await close_session(fake, "cs_1")

    assert fake.expired == []


async def test_paid_session_carries_what_mark_paid_checks(fake):
    fake.pay("cs_1")

    assert paid_session(await fake.retrieve_session("cs_1")) == PaidSession(
        session_id="cs_1",
        payment_status="paid",
        amount_total=1_150_000,
        currency="vnd",
        order_id="42",
        payment_intent_id="pi_cs_1",
    )


async def test_expiry_that_leaves_the_session_open_raises(fake, monkeypatch):
    async def still_open(session_id: str):
        return fake.sessions[session_id]

    monkeypatch.setattr(fake, "expire_session", still_open)

    with pytest.raises(PaymentProviderError):
        await close_session(fake, "cs_1")
