"""The mail that asks a new customer to confirm their address. The job holds the address and the
token; only the username is read from the database."""

import re
from hashlib import sha256
from urllib.parse import urlencode

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.repository import UserRepository
from app.modules.notifications.email_service import Email
from app.modules.notifications.mail import Mail
from app.modules.notifications.templating import render

SUBJECT = "Xác thực email cho tài khoản Bike Shop"

# Anyone can register with someone else's address and pick the username, so a name that could
# carry a message or a link is left out of the mail.
_SHOWN_NAME = re.compile(r"[\w.@+-]{3,50}")


async def build_verification_mail(
    session: AsyncSession, user_id: str, email: str, token: str, frontend_url: str
) -> Mail | None:
    """None when the account is gone."""
    user = await UserRepository(session).get_by_id(user_id)
    if user is None:
        return None

    name = f" {user.username}" if _SHOWN_NAME.fullmatch(user.username) else ""
    context = {
        "heading": "Xác thực địa chỉ email",
        # "bạn": whoever reads this may not be the one who registered.
        "recipient": "bạn",
        "intro": f"Địa chỉ email này vừa được dùng để đăng ký tài khoản{name} tại Bike Shop. "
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
