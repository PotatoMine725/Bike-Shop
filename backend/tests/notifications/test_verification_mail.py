"""What the verification mail says."""

from hashlib import sha256

import pytest

from app.modules.notifications.templating import render
from app.modules.notifications.verification_mail import build_verification_mail
from tests.orders.conftest import make_user

EMAIL = "an.nguyen@example.com"
TOKEN = "tok_EN-123"
FRONTEND_URL = "https://shop.example/"
LINK = "https://shop.example/verify-email?token=tok_EN-123"


async def _mail(factory, username="an.nguyen", token=TOKEN, user_id=None):
    user_id = user_id or await make_user(factory, username)
    async with factory() as session:
        return await build_verification_mail(session, user_id, EMAIL, token, FRONTEND_URL)


def _bodies(mail) -> tuple[str, str]:
    return mail.email.html, mail.email.text


async def test_verification_mail(session_factory):
    mail = await _mail(session_factory)

    assert mail.email.to == EMAIL
    assert mail.email.subject == "Xác thực email cho tài khoản Bike Shop"
    assert f'href="{LINK}"' in mail.email.html
    assert LINK in mail.email.text
    for body in _bodies(mail):
        assert "đăng ký tài khoản an.nguyen tại Bike Shop" in body
        assert "24 giờ kể từ lúc đăng ký" in body
        assert "Xác thực email" in body
        assert "Nếu bạn không đăng ký tài khoản này, hãy bỏ qua thư." in body
        assert "đơn" not in body


async def test_key_hides_the_token(session_factory):
    user_id = await make_user(session_factory, "an.nguyen")

    first = await _mail(session_factory, user_id=user_id)
    other = await _mail(session_factory, user_id=user_id, token="another")

    assert first.key == "mail:verify:" + sha256(TOKEN.encode()).hexdigest()
    assert other.key != first.key


@pytest.mark.parametrize("username", ["bao_123", "an@example.com", "nguyễn", "x" * 50])
async def test_ordinary_names_are_shown(session_factory, username):
    mail = await _mail(session_factory, username)

    for body in _bodies(mail):
        assert f"tài khoản {username} tại" in body


@pytest.mark.parametrize(
    "username",
    ["<b>x</b>", "Trúng thưởng https://evil.example", "a.b/c", "abc\nd", "x" * 51],
)
async def test_strange_names_are_left_out(session_factory, username):
    mail = await _mail(session_factory, username)

    for body in _bodies(mail):
        assert username not in body
        assert "đăng ký tài khoản tại Bike Shop" in body


async def test_missing_account(session_factory):
    assert await _mail(session_factory, user_id="nope") is None


def test_html_is_escaped():
    body = render("verify_email.html", heading="H", recipient="R", intro="<b>x</b>", link='"><i>')

    assert "&lt;b&gt;" in body
    assert "<b>" not in body and "<i>" not in body
