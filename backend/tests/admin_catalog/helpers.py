from tests.orders.conftest import fetch_all


async def snapshot(factory) -> tuple:
    """Every product and variant row, to prove that a rejected request changed nothing."""
    return (
        await fetch_all(factory, "SELECT to_jsonb(p) FROM products p ORDER BY id"),
        await fetch_all(factory, "SELECT to_jsonb(v) FROM product_variants v ORDER BY id"),
    )


def error(response) -> tuple[int, str]:
    return response.status_code, response.json()["code"]
