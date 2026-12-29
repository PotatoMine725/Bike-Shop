"""Pure text builders for the knowledge base: no DB, no network (spec section 6.2, 6.3)."""

import hashlib
import re
from typing import Any

from pydantic import BaseModel, ConfigDict

MAX_CHARS = 1800
OVERLAP = 150
_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+")
_HEADING = re.compile(r"^## +(.+?)\s*$", re.MULTILINE)


class ProductIndexView(BaseModel):
    """What the indexer may know about a product. Live data (price, stock, size, rating)
    has no field here on purpose (CHAT-041); extra fields are rejected."""

    model_config = ConfigDict(extra="forbid")

    id: int
    name: str
    type: str
    category_name: str
    category_slug: str
    brand_name: str
    brand_slug: str
    specs: dict[str, Any] = {}
    description: str = ""


def _fmt(value: Any) -> str:
    if isinstance(value, list | tuple):
        return ", ".join(str(v) for v in value)
    if isinstance(value, bool):
        return "có" if value else "không"
    return str(value)


def build_product_text(p: ProductIndexView) -> str:
    """CHAT-040: name – type – category – brand, then specs (one `key: value` per line),
    then description. Empty sections are left out."""
    parts = [" – ".join((p.name, p.type, p.category_name, p.brand_name))]
    if p.specs:
        parts.append("Thông số:\n" + "\n".join(f"{k}: {_fmt(v)}" for k, v in p.specs.items()))
    if p.description.strip():
        parts.append("Mô tả:\n" + p.description.strip())
    return "\n".join(parts)


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def document_hash(title: str, content: str) -> str:
    """Hash stored in `kb_documents.content_hash` / `indexed_hash`: any change of what the
    chunks are built from (title or content) changes it."""
    return content_hash(f"{title}\n{content}")


def _pieces(text: str, budget: int) -> list[tuple[str, str]]:
    """Split into (separator_before, piece) with every piece <= budget: by paragraph, then
    sentence, then hard cut."""
    out: list[tuple[str, str]] = []
    for para in (p.strip() for p in re.split(r"\n\s*\n", text)):
        if not para:
            continue
        sep = "\n\n"
        if len(para) <= budget:
            out.append((sep, para))
            continue
        for sentence in _SENTENCE_END.split(para):
            while len(sentence) > budget:
                out.append((sep, sentence[:budget]))
                sentence, sep = sentence[budget:], ""
            if sentence:
                out.append((sep, sentence))
            sep = " "
    return out


def chunk_text(text: str, *, max_chars: int = MAX_CHARS, overlap: int = OVERLAP) -> list[str]:
    text = text.strip()
    if not text:
        return []
    if len(text) <= max_chars:
        return [text]
    budget = max_chars - overlap - 1  # room left once overlap and newline are prepended
    packed: list[str] = []
    current = ""
    for sep, piece in _pieces(text, budget):
        if current and len(current) + len(sep) + len(piece) > budget:
            packed.append(current)
            current = piece
        else:
            current = f"{current}{sep}{piece}" if current else piece
    if current:
        packed.append(current)
    tails = (prev[-overlap:] for prev in packed)
    return [packed[0]] + [f"{tail}\n{nxt}" for tail, nxt in zip(tails, packed[1:], strict=False)]


def _section_chunks(prefix: str, body: str) -> list[str]:
    room = MAX_CHARS - len(prefix) - 1
    return [f"{prefix}\n{part}" for part in chunk_text(body, max_chars=room, overlap=OVERLAP)]


def chunk_document(source_type: str, title: str, content: str) -> list[str]:
    """Table 6.3. Every chunk of a policy/guide starts with `Title › Heading`."""
    if source_type == "product":
        return chunk_text(content)
    if source_type == "faq":
        return chunk_text(f"{title}\n{content}")
    if source_type not in ("policy", "guide"):
        raise ValueError(f"unknown source_type: {source_type}")

    matches = list(_HEADING.finditer(content))
    chunks = _section_chunks(title, content[: matches[0].start()] if matches else content)
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(content)
        chunks += _section_chunks(f"{title} › {m.group(1)}", content[m.end() : end])
    return chunks
