"""Seams to other teams' services. The chatbot talks to these Protocols only; real
implementations are wired in Task 24, fixture-backed fakes serve until then."""

from datetime import datetime
from typing import Protocol

from .chunker import ProductIndexView


class ProductIndexSource(Protocol):
    async def get_for_index(self, product_id: int) -> ProductIndexView | None:
        """None when the product does not exist or `is_active` is false."""

    async def list_active_ids(self) -> list[int]: ...

    async def list_changed_since(self, since: datetime | None) -> list[tuple[int, datetime]]:
        """(id, updated_at) of products changed after `since`; every product, hidden ones
        included, when `since` is None."""


def get_product_index_source() -> ProductIndexSource:
    """Seam for workers and the CLI. Wired to the real catalog service in Task 24."""
    raise RuntimeError("ProductIndexSource is not wired yet")
