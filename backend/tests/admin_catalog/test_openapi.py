from app.main import app

ENDPOINTS = {
    ("/api/admin/categories", "get"): set(),
    ("/api/admin/products", "get"): {"422"},
    ("/api/admin/products/{product_id}", "get"): {"404", "422"},
    ("/api/admin/products", "post"): {"409", "422"},
    ("/api/admin/products/{product_id}", "patch"): {"404", "409", "422"},
    ("/api/admin/products/{product_id}", "delete"): {"404", "409", "422"},
    ("/api/admin/variants", "post"): {"404", "409", "422"},
    ("/api/admin/variants/{variant_id}", "patch"): {"404", "409", "422"},
    ("/api/admin/variants/{variant_id}", "delete"): {"404", "409", "422"},
    ("/api/admin/uploads", "post"): {"413", "415", "422", "502", "503"},
    ("/api/admin/products/{product_id}/images", "put"): {"404", "422"},
}
ERROR_REF = "#/components/schemas/ErrorBody"


def test_openapi_documents_admin_endpoints():
    paths = app.openapi()["paths"]
    for (path, method), errors in ENDPOINTS.items():
        op = paths[path][method]
        assert op["security"] == [{"HTTPBearer": []}], (path, method)
        for code in errors | {"401", "403"}:
            content = op["responses"][code]["content"]["application/json"]
            assert content["schema"] == {"$ref": ERROR_REF}, (path, method, code)


def test_openapi_documents_the_upload_form():
    body = app.openapi()["paths"]["/api/admin/uploads"]["post"]["requestBody"]

    schema = body["content"]["multipart/form-data"]["schema"]
    assert body["required"] is True
    assert schema["required"] == ["file"]
    assert schema["properties"]["file"] == {"type": "string", "format": "binary"}
