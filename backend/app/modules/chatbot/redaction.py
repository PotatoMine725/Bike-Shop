"""Input hygiene: Unicode normalisation and removal of data that must never reach the model
or the database (CHAT-126)."""

import re
import unicodedata

MASK = "[đã ẩn]"

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# 13-19 digits, optionally separated by single spaces or dashes: payment card numbers.
_CARD = re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)")
# Vietnamese phone: 0 or +84, then 9-10 digits; spaces, dots and dashes allowed between them.
_PHONE = re.compile(r"(?<![\d+])(?:\+84|0)(?:[ .-]?\d){9,10}(?!\d)")


def normalize_input(text: str) -> str:
    """NFC so that 'à' typed as 'a' + combining grave matches the stored text, then trim."""
    return unicodedata.normalize("NFC", text).strip()


def redact_pii(text: str) -> str:
    """Mask emails, card numbers and phone numbers. Order codes like BK2612-0042 survive."""
    for pattern in (_EMAIL, _CARD, _PHONE):
        text = pattern.sub(MASK, text)
    return text
