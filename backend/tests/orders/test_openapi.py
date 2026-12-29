from app.main import app

ENDPOINTS = {
    ("/api/orders/checkout", "post"): {"409", "422", "502", "503"},
    ("/api/orders/quote", "post"): {"409", "422"},
    ("/api/orders", "get"): {"422"},
    ("/api/orders/{code}", "get"): {"404"},
    ("/api/orders/{code}/cancel", "post"): {"404", "409", "502", "503"},
    ("/api/admin/orders", "get"): {"403", "422"},
    ("/api/admin/orders/{order_id}/status", "patch"): {"403", "404", "409", "422", "502", "503"},
    ("/api/admin/orders/{order_id}", "get"): {"403", "404", "422"},
    ("/api/admin/orders/{order_id}/refund", "post"): {"403", "404", "409", "422", "502", "503"},
}
ERROR_REF = "#/components/schemas/ErrorBody"


def test_openapi_lists_order_endpoints():
    paths = app.openapi()["paths"]
    for (path, method), errors in ENDPOINTS.items():
        op = paths[path][method]
        assert op["security"] == [{"HTTPBearer": []}], (path, method)
        assert "401" in op["responses"], (path, method)
        for code in errors:
            content = op["responses"][code]["content"]["application/json"]
            assert content["schema"] == {"$ref": ERROR_REF}, (path, method, code)
            assert op["responses"][code]["description"].startswith("`code`:"), (path, code)
    assert "201" in paths["/api/orders/checkout"]["post"]["responses"]
