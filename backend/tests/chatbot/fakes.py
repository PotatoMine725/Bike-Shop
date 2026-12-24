import uuid
from datetime import UTC, datetime

from app.modules.chatbot.chunker import ProductIndexView


class FakeProductSource:
    """In-memory ProductIndexSource. `products` holds only active ones, like the real one."""

    def __init__(self, products: list[ProductIndexView] | None = None) -> None:
        self.products = {p.id: p for p in products or []}
        self.updated_at: dict[int, datetime] = {
            p.id: datetime.now(UTC) for p in self.products.values()
        }

    def add(self, p: ProductIndexView, updated_at: datetime | None = None) -> None:
        self.products[p.id] = p
        self.updated_at[p.id] = updated_at or datetime.now(UTC)

    def hide(self, product_id: int) -> None:
        self.products.pop(product_id, None)
        self.updated_at[product_id] = datetime.now(UTC)

    async def get_for_index(self, product_id: int) -> ProductIndexView | None:
        return self.products.get(product_id)

    async def list_active_ids(self) -> list[int]:
        return sorted(self.products)

    async def list_changed_since(self, since: datetime | None) -> list[tuple[int, datetime]]:
        return [(i, t) for i, t in sorted(self.updated_at.items()) if since is None or t > since]


def uid(n: int) -> str:
    """A stable user id in the shape the auth module issues (a UUID string)."""
    return str(uuid.UUID(int=n))
