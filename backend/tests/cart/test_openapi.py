from app.main import app

ENDPOINTS = {
    ("/api/cart", "get"): set(),
    ("/api/cart/items", "post"): {"404", "409", "422"},
    ("/api/cart/items/{item_id}", "patch"): {"404", "409", "422"},
    ("/api/cart/items/{item_id}", "delete"): {"404", "422"},
    ("/api/cart/merge", "post"): {"422"},
}
ERROR_REF = "#/components/schemas/ErrorBody"


def test_openapi_lists_cart_endpoints():
    schema = app.openapi()
    paths = schema["paths"]
    for (path, method), errors in ENDPOINTS.items():
        op = paths[path][method]
        assert op["security"] == [{"HTTPBearer": []}], (path, method)
        assert "401" in op["responses"], (path, method)
        for code in errors:
            content = op["responses"][code]["content"]["application/json"]
            assert content["schema"] == {"$ref": ERROR_REF}, (path, method, code)
    assert set(schema["components"]["schemas"]["ErrorBody"]["properties"]) == {"code", "message"}
