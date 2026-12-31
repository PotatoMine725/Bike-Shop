"""Renders the mail templates. Knows nothing about orders, so other mails can use it."""

from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

_env = Environment(
    loader=FileSystemLoader(Path(__file__).parent / "templates"),
    # HTML only: a plain text body must show what the customer typed.
    autoescape=select_autoescape(["html"], default=False),
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
)


def vnd(value: int) -> str:
    return f"{value:,}".replace(",", ".") + " ₫"


_env.filters["vnd"] = vnd


def render(name: str, **context: object) -> str:
    return _env.get_template(name).render(**context)
