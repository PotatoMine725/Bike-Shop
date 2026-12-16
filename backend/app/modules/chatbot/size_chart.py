"""`kb/size_chart.json`: the single source of truth for frame sizes (spec 6.5). Both the
`recommend_frame_size` tool and the `bang-size` guide are derived from it."""

import json
from pathlib import Path

KB_DIR = Path(__file__).parent / "kb"
SIZE_CHART_PATH = KB_DIR / "size_chart.json"
BANG_SIZE_SLUG = "bang-size"
BANG_SIZE_TITLE = "Bảng chọn size khung xe"

SizeChart = dict[str, list[dict]]

BIKE_TYPE_LABELS = {
    "road": "Xe road",
    "mtb": "Xe MTB",
    "touring": "Xe touring",
    "hybrid": "Xe hybrid",
    "kids": "Xe trẻ em",
}


def load_size_chart(path: Path = SIZE_CHART_PATH) -> SizeChart:
    return json.loads(path.read_text(encoding="utf-8"))


def render_size_guide(chart: SizeChart) -> str:
    """Markdown body of the `bang-size` guide: one `##` section (= one chunk) per bike type."""
    parts = [
        "Chọn size theo chiều cao và loại xe. Mỗi khoảng tính từ chiều cao nhỏ (gồm) đến "
        "chiều cao lớn (không gồm); khoảng cuối cùng gồm cả hai đầu."
    ]
    for bike_type, rows in chart.items():
        lines = [
            f"## {BIKE_TYPE_LABELS.get(bike_type, bike_type)}",
            "| Chiều cao (cm) | Size | Ghi chú |",
            "|---|---|---|",
            *(f"| {r['min_cm']}–{r['max_cm']} | {r['size']} | {r['note']} |" for r in rows),
        ]
        parts.append("\n".join(lines))
    return "\n\n".join(parts) + "\n"
