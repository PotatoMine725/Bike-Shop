from app.main import app


def test_openapi_lists_catalog_endpoints():
    paths = app.openapi()["paths"]
    for path in ("/api/categories", "/api/brands", "/api/products", "/api/products/{slug}"):
        assert "get" in paths[path]
    params = {p["name"] for p in paths["/api/products"]["get"]["parameters"]}
    assert {"q", "category", "brand", "min_price", "max_price", "frame_size", "sort"} <= params
    assert {"page", "page_size"} <= params
