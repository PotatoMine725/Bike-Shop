from app.main import app

ERROR_REF = "#/components/schemas/ErrorBody"


def test_openapi_lists_validate():
    op = app.openapi()["paths"]["/api/coupons/validate"]["post"]

    assert op["security"] == [{"HTTPBearer": []}]
    assert "401" in op["responses"]
    for status in ("400", "404", "409", "422"):
        content = op["responses"][status]["content"]["application/json"]
        assert content["schema"] == {"$ref": ERROR_REF}, status
        assert op["responses"][status]["description"].startswith("`code`:"), status


ADMIN_ENDPOINTS = {
    ("/api/admin/coupons", "get"): {"422"},
    ("/api/admin/coupons", "post"): {"409", "422"},
    ("/api/admin/coupons/{coupon_id}", "get"): {"404", "422"},
    ("/api/admin/coupons/{coupon_id}", "patch"): {"404", "409", "422"},
    ("/api/admin/coupons/{coupon_id}", "delete"): {"404", "409", "422"},
}


def test_openapi_lists_admin_endpoints():
    paths = app.openapi()["paths"]
    for (path, method), errors in ADMIN_ENDPOINTS.items():
        op = paths[path][method]
        assert op["security"] == [{"HTTPBearer": []}], (path, method)
        for code in errors | {"401", "403"}:
            content = op["responses"][code]["content"]["application/json"]
            assert content["schema"] == {"$ref": ERROR_REF}, (path, method, code)
