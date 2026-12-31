"""Who may call `GET /api/admin/stats`, and with which parameters."""

import pytest

from .conftest import DAY, URL, auth, make_user


@pytest.mark.parametrize("params", [DAY, {}])
async def test_no_token_is_401(api, params):
    r = await api.get(URL, params=params)
    assert r.status_code == 401
    assert r.json()["code"] == "unauthorized"


@pytest.mark.parametrize("params", [DAY, {}])
async def test_customer_is_403(api, session_factory, params):
    headers = auth(await make_user(session_factory))
    r = await api.get(URL, params=params, headers=headers)
    assert r.status_code == 403
    assert r.json()["code"] == "forbidden"


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"to": "2026-12-30"}, "from"),
        ({"from": "2026-12-30"}, "to"),
        ({"from": "30/12/2026", "to": "2026-12-30"}, "from"),
        ({"from": "2026-02-30", "to": "2026-12-30"}, "from"),
        ({"from": "2026-12-30", "to": ""}, "to"),
        ({"from": "2026-12-31", "to": "2026-12-30"}, "from"),
    ],
)
async def test_bad_range_is_422(api, admin, params, field):
    r = await api.get(URL, params=params, headers=admin)
    assert r.status_code == 422
    assert r.json()["code"] == "validation_error"
    assert r.json()["message"].startswith(field)


async def test_openapi(api):
    spec = (await api.get("/api/openapi.json")).json()
    operation = spec["paths"][URL]["get"]
    assert operation["security"] == [{"HTTPBearer": []}]
    required = {p["name"]: p["required"] for p in operation["parameters"]}
    assert required == {"from": True, "to": True}
    for status in ("401", "403", "422"):
        schema = operation["responses"][status]["content"]["application/json"]["schema"]
        assert schema == {"$ref": "#/components/schemas/ErrorBody"}
