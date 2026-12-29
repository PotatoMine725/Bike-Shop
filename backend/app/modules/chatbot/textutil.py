import re
import unicodedata


def fold(text: str) -> str:
    """Lowercase and strip accents so 'Bảo' matches 'bao'."""
    text = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D").lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def slugify(text: str, *, max_len: int = 80, default: str = "tai-lieu") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", fold(text)).strip("-")[:max_len].strip("-")
    return slug or default
