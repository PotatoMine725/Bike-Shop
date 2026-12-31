"""The mail that asks a new customer to confirm their address. The job holds the address and the
token; the database is only asked whether the account still exists."""

from hashlib import sha256
from urllib.parse import urlencode

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.repository import UserRepository
from app.modules.notifications.email_service import Email
from app.modules.notifications.mail import Mail
from app.modules.notifications.templating import render

SUBJECT = "Xác thực email cho tài khoản Bike Shop"


async def build_verification_mail(
    session: AsyncSession, user_id: str, email: str, token: str, frontend_url: str
) -> Mail | None:
    """None when the account is gone."""
    if await UserRepository(session).get_by_id(user_id) is None:
        return None

    context = {
        "heading": "Xác thực địa chỉ email",
        # "bạn": whoever reads this may not be the one who registered.
        "recipient": "bạn",
        # No username: whoever registers picks it, possibly with someone else's address, and mail
        # apps turn names such as "www.evil.com" into links.
        "intro": "Địa chỉ email này vừa được dùng để đăng ký tài khoản tại Bike Shop. "
        "Mở liên kết bên dưới để xác thực.",
        "link": f"{frontend_url.rstrip('/')}/verify-email?{urlencode({'token': token})}",
    }
    return Mail(
        # A hash: the token must not be readable in Redis.
        key=f"mail:verify:{sha256(token.encode()).hexdigest()}",
        email=Email(
            to=email,
            subject=SUBJECT,
            html=render("verify_email.html", **context),
            text=render("verify_email.txt", **context),
        ),
    )
