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
