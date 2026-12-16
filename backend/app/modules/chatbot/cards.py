"""Product cards (spec 9.3). The model only names product ids in a `[[cards:1,2]]` marker;
the backend builds the cards from this turn's tool results."""

from typing import Any

OPEN = "[["
CLOSE = "]]"
PREFIX = "cards:"
MAX_CARDS = 3


class CardMarkerFilter:
    """Streaming filter that removes `[[cards:...]]` from the text and collects the ids.

    `feed` returns what may be shown now; anything that could still turn into a marker is
    held back, so a marker split across tokens never leaks (CHAT-076)."""

    def __init__(self) -> None:
        self._held = ""  # a trailing "[" that may become "[["
        self._marker: str | None = None  # text after "[[" while a marker is open
        self._ids: list[int] = []

    def feed(self, text: str) -> str:
        out: list[str] = []
        data, self._held = self._held + text, ""
        while data:
            if self._marker is None:
                start = data.find(OPEN)
                if start >= 0:
                    out.append(data[:start])
                    self._marker, data = "", data[start + len(OPEN) :]
                    continue
                if data.endswith("["):
                    out.append(data[:-1])
                    self._held = "["
                else:
                    out.append(data)
                break
            self._marker += data
            data = ""
            head = self._marker[: len(PREFIX)]
            if not PREFIX.startswith(head) and not self._marker.startswith(PREFIX):
                # "[[something else": plain text, give it back unchanged.
                out.append(OPEN + self._marker)
                self._marker = None
                continue
            end = self._marker.find(CLOSE)
            if end >= 0:
                if self._marker.startswith(PREFIX):
                    self._parse(self._marker[len(PREFIX) : end])
                data = self._marker[end + len(CLOSE) :]
                self._marker = None
        return "".join(out)

    def _parse(self, body: str) -> None:
        self._ids += [int(p) for p in (x.strip() for x in body.split(",")) if p.isdigit()]

    def finish(self) -> tuple[str, list[int]]:
        """(text still owed to the reader, ids in order). An unclosed marker is dropped
        together with everything after it (CHAT-078)."""
        rest = self._held if self._marker is None else ""
        self._held, self._marker = "", None
        return rest, list(self._ids)


def build_cards(ids: list[int], snapshots: dict[int, dict[str, Any]], *, limit: int = MAX_CARDS):
    """Cards for ids that appeared in this turn's tool results: deduplicated, in order, at
    most `limit`. Pure: prices come from the snapshot, never from the database."""
    cards: list[dict[str, Any]] = []
    seen: set[int] = set()
    for pid in ids:
        snap = snapshots.get(pid)
        if snap is None or pid in seen:
            continue
        seen.add(pid)
        cards.append(
            {
                "product_id": pid,
                "name": snap["name"],
                "price": snap["min_price"],
                "image_url": snap.get("image_url"),
                "url": snap["url"],
                "in_stock": snap["in_stock"],
            }
        )
        if len(cards) == limit:
            break
    return cards


def collect_snapshots(tool_name: str, result: dict[str, Any], into: dict[int, dict[str, Any]]):
    """Remember what the tools said about each product during this turn."""
    if "error" in result:
        return
    if tool_name == "search_products":
        for item in result.get("items", []):
            into[item["product_id"]] = {
                "name": item["name"],
                "min_price": item["min_price"],
                "image_url": item.get("image_url"),
                "url": item["url"],
                "in_stock": item["in_stock"],
            }
    elif tool_name == "get_product_detail":
        variants = result.get("variants", [])
        into[result["product_id"]] = {
            "name": result["name"],
            "min_price": min((v["price"] for v in variants), default=0),
            "image_url": result.get("image_url"),
            "url": result["url"],
            "in_stock": any(v["stock"] > 0 for v in variants),
        }
