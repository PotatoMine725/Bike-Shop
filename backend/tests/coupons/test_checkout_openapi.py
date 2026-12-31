"""The coupon errors of quote and checkout are documented (#160)."""

import pytest

from app.main import app


@pytest.mark.parametrize("path", ["/api/orders/quote", "/api/orders/checkout"])
def test_openapi_lists_coupon_errors(path):
    responses = app.openapi()["paths"][path]["post"]["responses"]

    for status in ("400", "404"):
        schema = responses[status]["content"]["application/json"]["schema"]
        assert schema["$ref"].endswith("/ErrorBody")
    assert "coupon_exhausted" in responses["409"]["description"]
