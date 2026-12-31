"""The mail that sends a password reset link to a customer."""

from hashlib import sha256
from urllib.parse import urlencode

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.repository import UserRepository
from app.modules.notifications.email_service import Email
from app.modules.notifications.mail import Mail
from app.modules.notifications.templating import render

SUBJECT = "Đặt lại mật khẩu tài khoản Bike Shop"


async def build_password_reset_mail(
    session: AsyncSession, user_id: str, email: str, token: str, frontend_url: str
) -> Mail | None:
    """None when the account is gone."""
    if await UserRepository(session).get_by_id(user_id) is None:
        return None

    context = {
        "heading": "Đặt lại mật khẩu",
        "recipient": "bạn",
        "intro": "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Bike Shop của bạn. "
        "Mở liên kết bên dưới để tạo mật khẩu mới (liên kết có hiệu lực trong 30 phút).",
        "link": f"{frontend_url.rstrip('/')}/reset-password?{urlencode({'token': token})}",
    }
    return Mail(
        key=f"mail:pwd_reset:{sha256(token.encode()).hexdigest()}",
        email=Email(
            to=email,
            subject=SUBJECT,
            html=render("verify_email.html", **context),
            text=render("verify_email.txt", **context),
        ),
    )
