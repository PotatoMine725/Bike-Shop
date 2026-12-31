"""Limits on registration, which mails a link to any address typed in (issue #228)."""

import hashlib

from app.modules.chatbot.ratelimit import HOUR_MS, Decision, RateLimiter

DAY_MS = 24 * HOUR_MS
_MAIL_KEY = "auth:rl:mail"


def _email_key(email: str) -> str:
    # Hashed so that Redis never holds a readable address.
    return f"auth:rl:email:{hashlib.sha256(email.encode()).hexdigest()}"


class RegistrationLimiter:
    def __init__(
        self, limiter: RateLimiter, *, per_ip_hour: int, per_email_day: int, mails_per_day: int
    ) -> None:
        self.limiter = limiter
        self.per_ip_hour = per_ip_hour
        self.per_email_day = per_email_day
        self.mails_per_day = mails_per_day

    async def check(self, ip: str, email: str | None) -> Decision:
        windows = [(f"auth:rl:ip:{ip}", HOUR_MS, self.per_ip_hour)]
        if email:
            windows.append((_email_key(email), DAY_MS, self.per_email_day))
        return await self.limiter.check(windows)

    async def release_email(self, email: str | None) -> None:
        """No mail goes out for a failed registration, so it does not use up the address."""
        if email:
            await self.limiter.release([_email_key(email)])

    async def allow_mail(self) -> bool:
        """Count one verification mail against the shop's daily cap, unless it is used up."""
        return (await self.limiter.check([(_MAIL_KEY, DAY_MS, self.mails_per_day)])).allowed
