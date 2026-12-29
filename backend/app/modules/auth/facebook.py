import re
import time
from dataclasses import dataclass
from typing import Any

import httpx


class FacebookTokenError(Exception):
    pass


class FacebookLoginNotConfigured(Exception):
    pass


class FacebookAPIUnavailable(Exception):
    pass


@dataclass(frozen=True)
class FacebookIdentity:
    subject: str
    email: str | None
    first_name: str | None
    last_name: str | None


async def verify_facebook_access_token(
    token: str,
    app_id: str,
    app_secret: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> FacebookIdentity:
    if not app_id or not app_secret:
        raise FacebookLoginNotConfigured

    if client is None:
        async with httpx.AsyncClient(timeout=5.0) as owned_client:
            return await _verify_facebook_access_token(token, app_id, app_secret, owned_client)
    return await _verify_facebook_access_token(token, app_id, app_secret, client)


async def _verify_facebook_access_token(
    token: str,
    app_id: str,
    app_secret: str,
    client: httpx.AsyncClient,
) -> FacebookIdentity:
    try:
        debug_response = await client.get(
            "https://graph.facebook.com/debug_token",
            params={"input_token": token, "access_token": f"{app_id}|{app_secret}"},
        )
        debug_response.raise_for_status()
        debug_payload: Any = debug_response.json()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code < 500:
            raise FacebookTokenError from exc
        raise FacebookAPIUnavailable from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise FacebookAPIUnavailable from exc

    token_data = debug_payload.get("data") if isinstance(debug_payload, dict) else None
    if not isinstance(token_data, dict) or token_data.get("is_valid") is not True:
        raise FacebookTokenError
    if token_data.get("app_id") != app_id:
        raise FacebookTokenError

    subject = token_data.get("user_id")
    expires_at = token_data.get("expires_at")
    if (
        not isinstance(subject, str)
        or not subject
        or len(subject) > 255
        or isinstance(expires_at, bool)
        or not isinstance(expires_at, (int, float))
        or (expires_at != 0 and expires_at <= time.time())
    ):
        raise FacebookTokenError

    try:
        me_response = await client.get(
            "https://graph.facebook.com/me",
            params={"fields": "id,name,email", "access_token": token},
        )
        me_response.raise_for_status()
        profile: Any = me_response.json()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code < 500:
            raise FacebookTokenError from exc
        raise FacebookAPIUnavailable from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise FacebookAPIUnavailable from exc

    if not isinstance(profile, dict):
        raise FacebookTokenError
    profile_id = profile.get("id")
    if not isinstance(profile_id, str) or not profile_id or profile_id != subject:
        raise FacebookTokenError

    raw_email = profile.get("email")
    email = (
        raw_email.strip().lower()
        if isinstance(raw_email, str)
        and len(raw_email) <= 255
        and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", raw_email.strip())
        else None
    )
    name = profile.get("name")
    first_name = None
    last_name = None
    if isinstance(name, str) and name.strip():
        parts = name.strip().split(maxsplit=1)
        first_name = parts[0][:255]
        last_name = parts[1][:255] if len(parts) > 1 else None

    return FacebookIdentity(
        subject=subject,
        email=email,
        first_name=first_name,
        last_name=last_name,
    )
