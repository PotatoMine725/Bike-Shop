from app.main import app


def test_openapi_lists_catalog_endpoints():
    paths = app.openapi()["paths"]
    for path in ("/api/categories", "/api/brands", "/api/products", "/api/products/{slug}"):
        assert "get" in paths[path]
    params = {p["name"] for p in paths["/api/products"]["get"]["parameters"]}
    assert {"q", "category", "brand", "min_price", "max_price", "frame_size", "sort"} <= params
    assert {"page", "page_size"} <= params


def _schema_of(spec: dict, path: str, status: str) -> dict:
    response = spec["paths"][path]["get"]["responses"][status]
    ref = response["content"]["application/json"]["schema"]["$ref"]
    return spec["components"]["schemas"][ref.rsplit("/", 1)[-1]]


def test_openapi_documents_error_shape():
    spec = app.openapi()
    for path, status in (("/api/products", "422"), ("/api/products/{slug}", "404")):
        assert set(_schema_of(spec, path, status)["properties"]) == {"code", "message"}


def test_openapi_product_page_shape():
    spec = app.openapi()
    assert set(_schema_of(spec, "/api/products", "200")["required"]) == {
        "items",
        "page",
        "page_size",
        "total",
    }
