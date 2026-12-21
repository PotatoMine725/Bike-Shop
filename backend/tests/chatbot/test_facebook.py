import time

import httpx
import pytest

from app.modules.auth.facebook import (
    FacebookAPIUnavailable,
    FacebookIdentity,
    FacebookLoginNotConfigured,
    FacebookTokenError,
    verify_facebook_access_token,
)


def graph_client(
    *,
    token_data: dict | None = None,
    profile: dict | None = None,
    status_code: int = 200,
) -> httpx.AsyncClient:
    async def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/debug_token"):
            return httpx.Response(
                status_code,
                json={"data": token_data}
                if token_data is not None
                else {"data": {"is_valid": True}},
            )
        return httpx.Response(status_code, json=profile or {})

    return httpx.AsyncClient(transport=httpx.MockTransport(respond))


@pytest.mark.parametrize(
    "token_data",
    [
        {"is_valid": False, "app_id": "app", "user_id": "user", "expires_at": time.time() + 60},
        {
            "is_valid": True,
            "app_id": "other-app",
            "user_id": "user",
            "expires_at": time.time() + 60,
        },
        {"is_valid": True, "app_id": "app", "user_id": "user", "expires_at": time.time() - 1},
        {"is_valid": True, "app_id": "app", "expires_at": time.time() + 60},
    ],
)
async def test_verifier_rejects_invalid_expired_wrong_app_or_missing_user(token_data):
    async with graph_client(token_data=token_data) as client:
        with pytest.raises(FacebookTokenError):
            await verify_facebook_access_token("token", "app", "secret", client=client)


async def test_verifier_checks_graph_token_and_profile():
    async def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/debug_token"):
            assert request.url.params["input_token"] == "user-token"
            assert request.url.params["access_token"] == "app|secret"
            return httpx.Response(
                200,
                json={
                    "data": {
                        "is_valid": True,
                        "app_id": "app",
                        "user_id": "facebook-id",
                        "expires_at": time.time() + 60,
                    }
                },
            )
        assert request.url.path.endswith("/me")
        assert request.url.params["fields"] == "id,name,email"
        assert request.url.params["access_token"] == "user-token"
        return httpx.Response(
            200,
            json={"id": "facebook-id", "name": "First Last Name", "email": "User@Example.com"},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        identity = await verify_facebook_access_token("user-token", "app", "secret", client=client)

    assert identity == FacebookIdentity("facebook-id", "user@example.com", "First", "Last Name")


async def test_verifier_allows_missing_or_invalid_email():
    for email in (None, "not-an-email"):
        async with graph_client(
            token_data={
                "is_valid": True,
                "app_id": "app",
                "user_id": "facebook-id",
                "expires_at": 0,
            },
            profile={"id": "facebook-id", "name": "OnlyName", "email": email},
        ) as client:
            identity = await verify_facebook_access_token("token", "app", "secret", client=client)
        assert identity.email is None
        assert identity.first_name == "OnlyName"
        assert identity.last_name is None


async def test_verifier_rejects_mismatched_profile_id():
    async with graph_client(
        token_data={
            "is_valid": True,
            "app_id": "app",
            "user_id": "facebook-id",
            "expires_at": time.time() + 60,
        },
        profile={"id": "different-id"},
    ) as client:
        with pytest.raises(FacebookTokenError):
            await verify_facebook_access_token("token", "app", "secret", client=client)


async def test_verifier_reports_facebook_api_failure():
    async with graph_client(status_code=503) as client:
        with pytest.raises(FacebookAPIUnavailable):
            await verify_facebook_access_token("token", "app", "secret", client=client)


async def test_verifier_requires_app_credentials():
    with pytest.raises(FacebookLoginNotConfigured):
        await verify_facebook_access_token("token", "", "secret")
