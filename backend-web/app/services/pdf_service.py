from datetime import timezone
from typing import Iterable

from .. import config
from ..helpers import mask_account_number, utc_now

PAGE_WIDTH = 595.0
PAGE_HEIGHT = 842.0
MARGIN_X = 48.0  # ~16.9mm balanced A4 margin
CONTENT_W = PAGE_WIDTH - (MARGIN_X * 2)  # 499.0 pt
X_RIGHT = PAGE_WIDTH - MARGIN_X
Y_TOP = 794.0
Y_MIN_CONTENT = 66.0
Y_FOOTER_RULE = 44.0
Y_FOOTER_TEXT = 29.0

SLATE_DARK = (0.063, 0.094, 0.157)      # #101828
TEXT_BODY = (0.204, 0.251, 0.329)       # #344054
TEXT_MUTED = (0.400, 0.439, 0.522)      # #667085
BRAND_BLUE = (0.200, 0.655, 0.961)      # #33A7F5
BRAND_BLUE_SOFT = (0.937, 0.973, 1.000) # #EFF8FF
BG_CARD = (0.976, 0.980, 0.984)         # #F9FAFB
WHITE = (1.0, 1.0, 1.0)
BORDER_LIGHT = (0.918, 0.925, 0.941)    # #EAECF0
BORDER_MED = (0.816, 0.835, 0.867)      # #D0D5DD

SUCCESS_BG = (0.925, 0.992, 0.953)
SUCCESS_FG = (0.008, 0.478, 0.282)
WARN_BG = (1.000, 0.980, 0.922)
WARN_FG = (0.710, 0.278, 0.031)
ERR_BG = (0.996, 0.953, 0.949)
ERR_FG = (0.706, 0.137, 0.094)

# Standard Type1 Helvetica character width approximations (1/1000 em) for exact alignment
_CHAR_WIDTHS = {
    " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889, "&": 667, "'": 191,
    "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
    "0": 556, "1": 556, "2": 556, "3": 556, "4": 556, "5": 556, "6": 556, "7": 556,
    "8": 556, "9": 556, ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556,
    "@": 1015, "A": 667, "B": 667, "C": 722, "D": 722, "E": 667, "F": 611, "G": 778,
    "H": 722, "I": 278, "J": 500, "K": 667, "L": 556, "M": 833, "N": 722, "O": 778,
    "P": 667, "Q": 778, "R": 722, "S": 667, "T": 611, "U": 722, "V": 667, "W": 944,
    "X": 667, "Y": 667, "Z": 611, "[": 278, "\\": 278, "]": 278, "^": 469, "_": 556,
    "`": 333, "a": 556, "b": 556, "c": 500, "d": 556, "e": 556, "f": 278, "g": 556,
    "h": 556, "i": 222, "j": 222, "k": 500, "l": 222, "m": 833, "n": 556, "o": 556,
    "p": 556, "q": 556, "r": 333, "s": 500, "t": 278, "u": 556, "v": 500, "w": 722,
    "x": 500, "y": 500, "z": 500, "{": 334, "|": 260, "}": 334, "~": 584,
}


def _ascii_text(value: object) -> str:
    text = str(value if value is not None else "")
    replacements = {
        "₦": "NGN ",
        "—": "-",
        "–": "-",
        "•": "*",
        "·": "*",
        "’": "'",
        "‘": "'",
        "“": '"',
        "”": '"',
        "→": "->",
        "↑": "+",
        "↓": "-",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    return text.encode("ascii", "replace").decode("ascii")


def _pdf_escape(text: str) -> str:
    cleaned = _ascii_text(text)
    return (
        cleaned.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


def _measure_text(text: str, font: str, size: float) -> float:
    cleaned = _ascii_text(text)
    scale = 1.04 if font == "F2" else 1.0
    total_units = sum(_CHAR_WIDTHS.get(ch, 556) for ch in cleaned)
    return (total_units / 1000.0) * size * scale


def _truncate_to_width(text: object, font: str, size: float, max_width: float) -> str:
    cleaned = _ascii_text(text).strip()
    if _measure_text(cleaned, font, size) <= max_width:
        return cleaned
    ellipsis = "..."
    if max_width <= _measure_text(ellipsis, font, size):
        return ""
    while cleaned and _measure_text(cleaned + ellipsis, font, size) > max_width:
        cleaned = cleaned[:-1]
    return cleaned.rstrip() + ellipsis


def _rgb(color: tuple[float, float, float], fill: bool = True) -> str:
    op = "rg" if fill else "RG"
    return f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} {op}"


def _draw_rect(
    ops: list[str],
    x: float,
    y: float,
    w: float,
    h: float,
    *,
    fill: tuple[float, float, float] | None = None,
    stroke: tuple[float, float, float] | None = None,
    stroke_width: float = 0.6,
) -> None:
    parts = ["q"]
    if fill is not None:
        parts.append(_rgb(fill, fill=True))
    if stroke is not None:
        parts.append(_rgb(stroke, fill=False))
        parts.append(f"{stroke_width:.2f} w")
    paint = "B" if (fill is not None and stroke is not None) else ("f" if fill is not None else "S")
    parts.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re {paint}")
    parts.append("Q")
    ops.append(" ".join(parts))


def _draw_line(
    ops: list[str],
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    *,
    color: tuple[float, float, float] = BORDER_LIGHT,
    width: float = 0.6,
) -> None:
    ops.append(
        f"q {_rgb(color, fill=False)} {width:.2f} w "
        f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S Q"
    )


def _draw_text(
    ops: list[str],
    x: float,
    y: float,
    font: str,
    size: float,
    text: object,
    *,
    color: tuple[float, float, float] = TEXT_BODY,
) -> None:
    ops.append(
        f"q {_rgb(color, fill=True)} BT /{font} {size:.2f} Tf "
        f"{x:.2f} {y:.2f} Td ({_pdf_escape(str(text))}) Tj ET Q"
    )


def _draw_text_right(
    ops: list[str],
    right_x: float,
    y: float,
    font: str,
    size: float,
    text: object,
    *,
    color: tuple[float, float, float] = TEXT_BODY,
) -> None:
    clean = _ascii_text(text)
    w = _measure_text(clean, font, size)
    _draw_text(ops, right_x - w, y, font, size, clean, color=color)


def _draw_text_center(
    ops: list[str],
    center_x: float,
    y: float,
    font: str,
    size: float,
    text: object,
    *,
    color: tuple[float, float, float] = TEXT_BODY,
) -> None:
    clean = _ascii_text(text)
    w = _measure_text(clean, font, size)
    _draw_text(ops, center_x - (w / 2.0), y, font, size, clean, color=color)


def _status_colors(status: str) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    norm = str(status or "").strip().lower()
    if norm in {"success", "completed", "approved", "verified", "active"}:
        return SUCCESS_BG, SUCCESS_FG
    if norm in {"pending", "pending_review", "pending settlement", "partially completed", "in_progress"}:
        return WARN_BG, WARN_FG
    if norm in {"failed", "rejected", "reversed", "paused", "suspended", "skipped"}:
        return ERR_BG, ERR_FG
    return BG_CARD, TEXT_BODY


def _draw_status_pill(
    ops: list[str],
    center_x: float,
    bottom_y: float,
    label: str,
    *,
    min_width: float = 52.0,
    height: float = 14.0,
    font_size: float = 7.2,
) -> None:
    clean = _ascii_text(label or "-")
    bg, fg = _status_colors(clean)
    text_w = _measure_text(clean, "F2", font_size)
    pill_w = max(min_width, text_w + 14.0)
    pill_x = center_x - (pill_w / 2.0)
    _draw_rect(ops, pill_x, bottom_y, pill_w, height, fill=bg, stroke=bg, stroke_width=0.3)
    text_y = bottom_y + (height - font_size) / 2.0 + 1.0
    _draw_text_center(ops, center_x, text_y, "F2", font_size, clean, color=fg)


def _draw_brand_mark(ops: list[str], x: float, bottom_y: float) -> None:
    # Crisp PaySplit square emblem with diagonal split line
    size = 24.0
    _draw_rect(ops, x, bottom_y, size, size, fill=BRAND_BLUE, stroke=None)
    ops.append(
        f"q 1.000 1.000 1.000 RG 2.20 w 1 J "
        f"{x + 6:.2f} {bottom_y + 6:.2f} m {x + size - 6:.2f} {bottom_y + size - 6:.2f} l S Q"
    )
    _draw_rect(ops, x + 5.5, bottom_y + size - 8.5, 3.0, 3.0, fill=WHITE, stroke=None)
    _draw_rect(ops, x + size - 8.5, bottom_y + 5.5, 3.0, 3.0, fill=WHITE, stroke=None)


def _draw_branded_header(
    ops: list[str],
    *,
    doc_title: str,
    period_label: str,
    export_timestamp: str,
    doc_ref: str,
) -> float:
    _draw_brand_mark(ops, MARGIN_X, Y_TOP - 24.0)
    _draw_text(ops, MARGIN_X + 32.0, Y_TOP - 11.0, "F2", 16.0, "Paysplit", color=SLATE_DARK)
    _draw_text(
        ops,
        MARGIN_X + 32.0,
        Y_TOP - 22.0,
        "F1",
        7.5,
        "Automated Salary Partition & Disbursement",
        color=TEXT_MUTED,
    )

    _draw_text_right(ops, X_RIGHT, Y_TOP - 10.0, "F2", 14.0, doc_title, color=SLATE_DARK)
    _draw_text_right(ops, X_RIGHT, Y_TOP - 21.5, "F1", 8.0, f"Period: {period_label}", color=TEXT_MUTED)
    _draw_text_right(
        ops,
        X_RIGHT,
        Y_TOP - 31.5,
        "F1",
        8.0,
        f"Exported: {export_timestamp}  |  Ref: {doc_ref}",
        color=TEXT_MUTED,
    )

    rule_y = Y_TOP - 40.0
    _draw_line(ops, MARGIN_X, rule_y, MARGIN_X + 115.0, rule_y, color=BRAND_BLUE, width=1.6)
    _draw_line(ops, MARGIN_X + 115.0, rule_y, X_RIGHT, rule_y, color=BORDER_LIGHT, width=0.8)
    return rule_y - 14.0


def _draw_continuation_header(ops: list[str], *, doc_title: str, doc_ref: str) -> float:
    _draw_text(ops, MARGIN_X, Y_TOP - 8.0, "F2", 10.5, "Paysplit", color=SLATE_DARK)
    _draw_text_right(
        ops,
        X_RIGHT,
        Y_TOP - 8.0,
        "F1",
        8.5,
        f"{doc_title} (Continued)  |  Ref: {doc_ref}",
        color=TEXT_MUTED,
    )
    rule_y = Y_TOP - 16.0
    _draw_line(ops, MARGIN_X, rule_y, X_RIGHT, rule_y, color=BORDER_LIGHT, width=0.8)
    return rule_y - 14.0


def _draw_metadata_card(
    ops: list[str],
    *,
    top_y: float,
    left_heading: str,
    left_lines: list[tuple[str, str]],
    right_heading: str,
    right_lines: list[tuple[str, str]],
) -> float:
    max_lines = max(len(left_lines), len(right_lines))
    card_h = 28.0 + max_lines * 14.0
    bottom_y = top_y - card_h

    _draw_rect(ops, MARGIN_X, bottom_y, CONTENT_W, card_h, fill=BG_CARD, stroke=BORDER_LIGHT, stroke_width=0.7)
    mid_x = MARGIN_X + (CONTENT_W / 2.0)
    _draw_line(ops, mid_x, bottom_y + 8.0, mid_x, top_y - 8.0, color=BORDER_LIGHT, width=0.6)

    _draw_text(ops, MARGIN_X + 12.0, top_y - 16.0, "F2", 7.8, left_heading.upper(), color=TEXT_MUTED)
    for idx, (lbl, val) in enumerate(left_lines):
        ly = top_y - 31.0 - idx * 14.0
        _draw_text(ops, MARGIN_X + 12.0, ly, "F1", 8.2, f"{lbl}:", color=TEXT_MUTED)
        val_fit = _truncate_to_width(val, "F2", 8.2, (CONTENT_W / 2.0) - 92.0)
        _draw_text(ops, MARGIN_X + 82.0, ly, "F2", 8.2, val_fit, color=SLATE_DARK)

    _draw_text(ops, mid_x + 12.0, top_y - 16.0, "F2", 7.8, right_heading.upper(), color=TEXT_MUTED)
    for idx, (lbl, val) in enumerate(right_lines):
        ry = top_y - 31.0 - idx * 14.0
        _draw_text(ops, mid_x + 12.0, ry, "F1", 8.2, f"{lbl}:", color=TEXT_MUTED)
        val_fit = _truncate_to_width(val, "F2", 8.2, (CONTENT_W / 2.0) - 96.0)
        _draw_text(ops, mid_x + 86.0, ry, "F2", 8.2, val_fit, color=SLATE_DARK)

    return bottom_y - 10.0


def _draw_kpi_strip(
    ops: list[str],
    *,
    top_y: float,
    kpis: list[tuple[str, str, tuple[float, float, float]]],
) -> float:
    card_h = 46.0
    bottom_y = top_y - card_h
    _draw_rect(ops, MARGIN_X, bottom_y, CONTENT_W, card_h, fill=WHITE, stroke=BORDER_LIGHT, stroke_width=0.7)

    col_w = CONTENT_W / max(1, len(kpis))
    for idx, (label, val, val_color) in enumerate(kpis):
        cx = MARGIN_X + idx * col_w
        if idx > 0:
            _draw_line(ops, cx, bottom_y + 8.0, cx, top_y - 8.0, color=BORDER_LIGHT, width=0.6)
        _draw_text(ops, cx + 10.0, top_y - 16.0, "F1", 7.5, label, color=TEXT_MUTED)
        val_fit = _truncate_to_width(val, "F2", 10.5, col_w - 20.0)
        _draw_text(ops, cx + 10.0, bottom_y + 12.0, "F2", 10.5, val_fit, color=val_color)

    return bottom_y - 14.0


def _draw_table_header(
    ops: list[str],
    *,
    top_y: float,
    columns: list[dict],
) -> float:
    header_h = 22.0
    bottom_y = top_y - header_h
    _draw_rect(ops, MARGIN_X, bottom_y, CONTENT_W, header_h, fill=SLATE_DARK, stroke=None)

    x_cursor = MARGIN_X
    text_y = bottom_y + 7.5
    for col in columns:
        w = float(col["width"])
        align = col.get("align", "left")
        label = col["label"]
        if align == "right":
            _draw_text_right(ops, x_cursor + w - 8.0, text_y, "F2", 8.0, label, color=WHITE)
        elif align == "center":
            _draw_text_center(ops, x_cursor + (w / 2.0), text_y, "F2", 8.0, label, color=WHITE)
        else:
            _draw_text(ops, x_cursor + 8.0, text_y, "F2", 8.0, label, color=WHITE)
        x_cursor += w

    return bottom_y


def _draw_table_section(
    pages: list[list[str]],
    current_ops: list[str],
    *,
    start_y: float,
    doc_title: str,
    doc_ref: str,
    columns: list[dict],
    rows: list[list[dict]],
    empty_title: str,
    empty_subtitle: str = "",
) -> tuple[list[str], float]:
    y = _draw_table_header(current_ops, top_y=start_y, columns=columns)

    if not rows:
        empty_h = 48.0
        if y - empty_h < Y_MIN_CONTENT:
            pages.append(current_ops)
            current_ops = []
            y = _draw_continuation_header(current_ops, doc_title=doc_title, doc_ref=doc_ref)
            y = _draw_table_header(current_ops, top_y=y, columns=columns)
        bottom_y = y - empty_h
        _draw_rect(current_ops, MARGIN_X, bottom_y, CONTENT_W, empty_h, fill=BG_CARD, stroke=BORDER_LIGHT, stroke_width=0.6)
        _draw_text_center(current_ops, MARGIN_X + CONTENT_W / 2.0, bottom_y + 27.0, "F2", 9.0, empty_title, color=SLATE_DARK)
        if empty_subtitle:
            _draw_text_center(current_ops, MARGIN_X + CONTENT_W / 2.0, bottom_y + 13.0, "F1", 8.0, empty_subtitle, color=TEXT_MUTED)
        return current_ops, bottom_y - 12.0

    for row_idx, row_cells in enumerate(rows):
        has_sub = any(cell.get("subtext") for cell in row_cells)
        row_h = 28.0 if has_sub else 22.0
        if y - row_h < Y_MIN_CONTENT:
            pages.append(current_ops)
            current_ops = []
            y = _draw_continuation_header(current_ops, doc_title=doc_title, doc_ref=doc_ref)
            y = _draw_table_header(current_ops, top_y=y, columns=columns)

        bottom_y = y - row_h
        row_bg = BG_CARD if row_idx % 2 == 1 else WHITE
        _draw_rect(current_ops, MARGIN_X, bottom_y, CONTENT_W, row_h, fill=row_bg, stroke=None)
        _draw_line(current_ops, MARGIN_X, bottom_y, X_RIGHT, bottom_y, color=BORDER_LIGHT, width=0.5)

        x_cursor = MARGIN_X
        for col, cell in zip(columns, row_cells):
            w = float(col["width"])
            align = col.get("align", "left")
            if cell.get("pill"):
                pill_bottom = bottom_y + (row_h - 14.0) / 2.0
                _draw_status_pill(current_ops, x_cursor + (w / 2.0), pill_bottom, str(cell.get("text") or "-"))
            else:
                font = cell.get("font", "F1")
                size = float(cell.get("size", 8.0))
                color = cell.get("color", TEXT_BODY)
                text_val = _truncate_to_width(cell.get("text", ""), font, size, w - 16.0)
                text_y = bottom_y + (row_h - 9.0 if has_sub and cell.get("subtext") else (row_h - size) / 2.0 + 1.0)

                if align == "right":
                    _draw_text_right(current_ops, x_cursor + w - 8.0, text_y, font, size, text_val, color=color)
                elif align == "center":
                    _draw_text_center(current_ops, x_cursor + (w / 2.0), text_y, font, size, text_val, color=color)
                else:
                    _draw_text(current_ops, x_cursor + 8.0, text_y, font, size, text_val, color=color)

                if cell.get("subtext"):
                    sub_val = _truncate_to_width(cell["subtext"], "F1", 6.8, w - 16.0)
                    _draw_text(current_ops, x_cursor + 8.0, bottom_y + 5.5, "F1", 6.8, sub_val, color=TEXT_MUTED)

            x_cursor += w

        y = bottom_y

    return current_ops, y - 12.0


def _finalize_running_footers(pages: list[list[str]], footer_note: str) -> list[list[str]]:
    total_pages = len(pages)
    finalized: list[list[str]] = []
    for idx, ops in enumerate(pages, start=1):
        page_ops = list(ops)
        _draw_line(page_ops, MARGIN_X, Y_FOOTER_RULE, X_RIGHT, Y_FOOTER_RULE, color=BORDER_LIGHT, width=0.6)
        _draw_text(page_ops, MARGIN_X, Y_FOOTER_TEXT, "F1", 7.5, footer_note, color=TEXT_MUTED)
        _draw_text_right(page_ops, X_RIGHT, Y_FOOTER_TEXT, "F2", 7.5, f"Page {idx} of {total_pages}", color=TEXT_MUTED)
        finalized.append(page_ops)
    return finalized


def _render_text_pages_pdf(pages_ops: list[list[str]]) -> bytes:
    """Assemble valid multi-page A4 PDF-1.4 bytes with exact byte-offset xref table."""
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages placeholder, 3: Regular Font, 4: Bold Font
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(b"")
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n"
    )
    objects.append(
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n"
    )

    page_obj_nums: list[int] = []
    next_obj_num = 5
    for ops in pages_ops:
        stream_str = "\n".join(ops) + "\n"
        stream_bytes = stream_str.encode("latin-1", "replace")
        content_num = next_obj_num
        page_num = next_obj_num + 1
        next_obj_num += 2

        objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"endstream\nendobj\n"
        )
        objects.append(
            f"{page_num} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_num} 0 R >>\nendobj\n".encode(
                "latin-1"
            )
        )
        page_obj_nums.append(page_num)

    kids = " ".join(f"{num} 0 R" for num in page_obj_nums)
    objects[1] = (
        f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>\nendobj\n"
    ).encode("latin-1")

    chunks = [b"%PDF-1.4\n"]
    offsets = [0]
    current_offset = len(chunks[0])

    for obj in objects:
        offsets.append(current_offset)
        chunks.append(obj)
        current_offset += len(obj)

    xref_start = current_offset
    xref_lines = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1")]
    for off in offsets[1:]:
        xref_lines.append(f"{off:010d} 00000 n \n".encode("latin-1"))

    trailer = (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_start}\n%%EOF\n"
    ).encode("latin-1")

    return b"".join(chunks + xref_lines + [trailer])


def load_receipt_split_context(conn, txn_row) -> tuple[str, dict | None, list[dict]]:
    """Fetch linked split rule & execution breakdown rows for a transaction receipt."""
    txn_id = txn_row["id"]
    exec_id = txn_row["execution_id"] if "execution_id" in txn_row.keys() else None

    rule_row = conn.execute(
        "SELECT rule_name FROM split_execution_items WHERE transaction_id = ?",
        (txn_id,),
    ).fetchone()
    rule_name = rule_row["rule_name"] if rule_row else ""

    if not exec_id:
        return rule_name, None, []

    from .split_service import serialize_execution

    exec_row = conn.execute(
        "SELECT * FROM split_executions WHERE id = ?",
        (exec_id,),
    ).fetchone()
    if not exec_row:
        return rule_name, None, []

    item_rows = conn.execute(
        """
        SELECT sei.*, b.bank_name AS ben_bank_name, b.account_number AS ben_account_number
        FROM split_execution_items sei
        LEFT JOIN split_rules sr ON sr.id = sei.rule_id
        LEFT JOIN beneficiaries b ON b.id = sr.beneficiary_id
        WHERE sei.execution_id = ?
        ORDER BY sei.priority ASC, sei.id ASC
        """,
        (exec_id,),
    ).fetchall()

    items: list[dict] = []
    for item in item_rows:
        acct_summary = f"Priority {item['priority']}"
        if item["destination_type"] == "beneficiary" and item["ben_account_number"]:
            acct_summary = f"{item['ben_bank_name'] or 'Bank'} * {mask_account_number(item['ben_account_number'])}"
        elif item["destination_type"] == "wallet":
            acct_summary = f"PaySplit Wallet * Priority {item['priority']}"

        items.append(
            {
                "id": item["id"],
                "ruleName": item["rule_name"],
                "destinationType": item["destination_type"],
                "destinationLabel": item["destination_label"],
                "method": item["method"],
                "value": float(item["value"]),
                "priority": int(item["priority"]),
                "requestedAmount": float(item["requested_amount"]),
                "allocatedAmount": float(item["allocated_amount"]),
                "status": item["status"],
                "accountSummary": acct_summary,
            }
        )

    return rule_name, serialize_execution(exec_row), items


def _format_export_ts() -> str:
    return utc_now().astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def build_statement_pdf(
    *,
    user: dict,
    rows: Iterable[dict],
    period_label: str,
    currency: str = "NGN",
) -> bytes:
    """Build an executive PaySplit Salary & Split Statement PDF."""
    row_list = list(rows)
    total_inflows = round(
        sum(float(r["amount"]) for r in row_list if r.get("direction") == "inflow" and r.get("status") == "Success"),
        2,
    )
    total_disbursed = round(
        sum(float(r["amount"]) for r in row_list if r.get("direction") != "inflow" and r.get("status") == "Success"),
        2,
    )
    net_retained = round(total_inflows - total_disbursed, 2)
    completed_splits = sum(
        1 for r in row_list if r.get("direction") != "inflow" and r.get("status") == "Success"
    )

    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip() or "PaySplit Account Holder"
    email = user.get("email", "")
    kyc_label = str(user.get("kyc_status") or "not_started").replace("_", " ").title()
    account_number = (
        user.get("account_number")
        or config.PAYSTACK_SHARED_ACCOUNT_NUMBER
        or "Paystack Checkout"
    )
    bank_name = (
        user.get("bank_name")
        or config.PAYSTACK_SHARED_BANK_NAME
        or "Paystack"
    )
    export_ts = _format_export_ts()
    doc_ref = f"STMT-{user.get('id', '0')}-{utc_now().strftime('%Y%m%d%H%M')}"
    doc_title = "Salary & Split Statement"

    pages: list[list[str]] = []
    first_ops: list[str] = []
    y = _draw_branded_header(
        first_ops,
        doc_title=doc_title,
        period_label=period_label,
        export_timestamp=export_ts,
        doc_ref=doc_ref,
    )
    y = _draw_metadata_card(
        first_ops,
        top_y=y,
        left_heading="Account Holder",
        left_lines=[
            ("Name", full_name),
            ("Email", email or "-"),
            ("Currency", currency.upper()),
        ],
        right_heading="Verification & Receiving Account",
        right_lines=[
            ("KYC Status", f"{kyc_label} ({user.get('tier') or 'Tier 1'})"),
            ("Account", f"{account_number}"),
            ("Institution", bank_name),
        ],
    )
    y = _draw_kpi_strip(
        first_ops,
        top_y=y,
        kpis=[
            ("Total Salary Inflow", f"NGN {total_inflows:,.2f}", SUCCESS_FG),
            ("Total Split Disbursed", f"NGN {total_disbursed:,.2f}", SLATE_DARK),
            ("Net Retained Balance", f"NGN {net_retained:,.2f}", BRAND_BLUE),
            ("Completed Splits", f"{completed_splits} / {len(row_list)} entries", SLATE_DARK),
        ],
    )

    columns = [
        {"label": "Date", "width": 68.0, "align": "left"},
        {"label": "Reference", "width": 126.0, "align": "left"},
        {"label": "Destination & Category", "width": 147.0, "align": "left"},
        {"label": "Status", "width": 68.0, "align": "center"},
        {"label": "Amount (NGN)", "width": 90.0, "align": "right"},
    ]
    table_rows = []
    for row in row_list:
        amt = float(row.get("amount") or 0.0)
        is_inflow = row.get("direction") == "inflow"
        signed_amt = f"+{amt:,.2f}" if is_inflow else f"-{amt:,.2f}"
        table_rows.append(
            [
                {"text": str(row.get("created_at", ""))[:10], "color": TEXT_MUTED},
                {"text": str(row.get("reference", "")), "font": "F2", "color": SLATE_DARK},
                {
                    "text": str(row.get("destination", "")),
                    "subtext": f"{row.get('category', 'General')} * {row.get('destination_type', row.get('type', ''))}",
                    "color": SLATE_DARK,
                },
                {"text": str(row.get("status", "")), "pill": True},
                {
                    "text": signed_amt,
                    "font": "F2",
                    "color": SUCCESS_FG if is_inflow else SLATE_DARK,
                },
            ]
        )

    last_ops, _ = _draw_table_section(
        pages,
        first_ops,
        start_y=y,
        doc_title=doc_title,
        doc_ref=doc_ref,
        columns=columns,
        rows=table_rows,
        empty_title="No transactions recorded for this period",
        empty_subtitle="Adjust your statement filters or fund your salary account to generate activity.",
    )
    pages.append(last_ops)

    finalized = _finalize_running_footers(
        pages,
        "Generated by PaySplit * Official System Statement * support@paysplit.app",
    )
    return _render_text_pages_pdf(finalized)


def build_receipt_pdf(
    *,
    user: dict,
    txn: dict,
    rule_name: str = "",
    execution: dict | None = None,
    execution_items: Iterable[dict] | None = None,
) -> bytes:
    """Build an executive PaySplit Payment & Split Receipt PDF with optional itemized split breakdown."""
    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip() or "PaySplit User"
    kyc_label = str(user.get("kyc_status") or "not_started").replace("_", " ").title()
    source_label = (
        "External Employer / Salary Pay-in"
        if txn.get("direction") == "inflow"
        else f"PaySplit Salary Account ({user.get('account_number') or 'Main'})"
    )
    fee_amount = float(txn.get("feeAmount") or 0.0)
    amount = float(txn.get("amount") or 0.0)
    export_ts = _format_export_ts()
    doc_ref = str(txn.get("reference") or "RECEIPT")
    doc_title = "Payment & Split Receipt"
    exec_items_list = list(execution_items or [])

    pages: list[list[str]] = []
    ops: list[str] = []
    y = _draw_branded_header(
        ops,
        doc_title=doc_title,
        period_label=str(txn.get("timestamp") or txn.get("date") or "-"),
        export_timestamp=export_ts,
        doc_ref=doc_ref,
    )

    # Primary Settlement Hero Card
    hero_h = 62.0
    hero_bottom = y - hero_h
    _draw_rect(ops, MARGIN_X, hero_bottom, CONTENT_W, hero_h, fill=BRAND_BLUE_SOFT, stroke=BORDER_LIGHT, stroke_width=0.7)
    _draw_text(ops, MARGIN_X + 14.0, y - 18.0, "F2", 8.0, "SETTLED TRANSACTION AMOUNT", color=TEXT_MUTED)
    _draw_text(ops, MARGIN_X + 14.0, hero_bottom + 14.0, "F2", 20.0, f"NGN {amount:,.2f}", color=SLATE_DARK)
    _draw_status_pill(ops, X_RIGHT - 48.0, hero_bottom + 24.0, str(txn.get("status") or "Success"), min_width=64.0, height=16.0, font_size=8.0)
    if fee_amount > 0:
        _draw_text_right(ops, X_RIGHT - 14.0, hero_bottom + 10.0, "F1", 7.8, f"Transfer Fee: NGN {fee_amount:,.2f}", color=TEXT_MUTED)
    y = hero_bottom - 12.0

    y = _draw_metadata_card(
        ops,
        top_y=y,
        left_heading="Account & Settlement Details",
        left_lines=[
            ("Holder", full_name),
            ("Email", user.get("email") or "-"),
            ("KYC Status", f"{kyc_label} ({user.get('tier') or 'Tier 1'})"),
            ("Reference", str(txn.get("reference") or "-")),
            ("Provider Ref", str(txn.get("providerRef") or "Internal Ledger")),
        ],
        right_heading="Routing & Execution Details",
        right_lines=[
            ("Type", str(txn.get("destinationType") or txn.get("type") or "-")),
            ("Category", str(txn.get("category") or "General")),
            ("Source", source_label),
            ("Destination", str(txn.get("destination") or "-")),
            ("Split Rule", rule_name or ("Automatic Salary Split" if execution else "Direct Transfer")),
        ],
    )

    if execution:
        y = _draw_kpi_strip(
            ops,
            top_y=y,
            kpis=[
                ("Gross Salary Deposit", f"NGN {float(execution.get('submittedAmount') or amount):,.2f}", SLATE_DARK),
                ("Allocated to Wallets", f"NGN {float(execution.get('allocatedWalletsTotal') or 0):,.2f}", BRAND_BLUE),
                ("Sent to Beneficiaries", f"NGN {float(execution.get('allocatedBeneficiariesTotal') or 0):,.2f}", SLATE_DARK),
                ("Retained in Salary", f"NGN {float(execution.get('remainingAmount') or 0):,.2f}", SUCCESS_FG),
            ],
        )

    if exec_items_list:
        _draw_text(ops, MARGIN_X, y - 4.0, "F2", 9.5, f"Itemized Split Breakdown ({execution.get('payId') or doc_ref})", color=SLATE_DARK)
        y -= 14.0
        columns = [
            {"label": "Split Rule", "width": 115.0, "align": "left"},
            {"label": "Destination & Account", "width": 152.0, "align": "left"},
            {"label": "Rule Share", "width": 72.0, "align": "center"},
            {"label": "Status", "width": 68.0, "align": "center"},
            {"label": "Disbursed (NGN)", "width": 92.0, "align": "right"},
        ]
        item_rows = []
        for item in exec_items_list:
            rule_share = (
                f"{float(item['value']):g}%"
                if item.get("method") == "percentage"
                else f"NGN {float(item.get('value') or 0):,.0f}"
            )
            dest_label = item.get("destinationLabel") or item.get("ruleName") or "-"
            acct_sub = item.get("accountSummary") or f"Priority {item.get('priority', '-')}"
            disbursed = float(item.get("allocatedAmount") or 0.0)
            item_rows.append(
                [
                    {"text": str(item.get("ruleName") or "-"), "font": "F2", "color": SLATE_DARK},
                    {"text": dest_label, "subtext": acct_sub, "color": TEXT_BODY},
                    {"text": rule_share, "font": "F2", "color": TEXT_BODY},
                    {"text": str(item.get("status") or "-"), "pill": True},
                    {"text": f"{disbursed:,.2f}", "font": "F2", "color": SLATE_DARK},
                ]
            )
        ops, y = _draw_table_section(
            pages,
            ops,
            start_y=y,
            doc_title=doc_title,
            doc_ref=doc_ref,
            columns=columns,
            rows=item_rows,
            empty_title="No itemized split rules attached",
        )
    else:
        note_h = 34.0
        _draw_rect(ops, MARGIN_X, y - note_h, CONTENT_W, note_h, fill=BG_CARD, stroke=BORDER_LIGHT, stroke_width=0.6)
        _draw_text(
            ops,
            MARGIN_X + 12.0,
            y - 14.0,
            "F2",
            8.2,
            "Ledger Attestation",
            color=SLATE_DARK,
        )
        _draw_text(
            ops,
            MARGIN_X + 12.0,
            y - 26.0,
            "F1",
            7.8,
            "This receipt reflects a reconciled entry recorded on the PaySplit double-entry ledger.",
            color=TEXT_MUTED,
        )

    pages.append(ops)
    finalized = _finalize_running_footers(
        pages,
        "Generated by PaySplit * Official Payment Receipt * support@paysplit.app",
    )
    return _render_text_pages_pdf(finalized)


def build_admin_payout_report_pdf(
    *,
    admin_user: dict,
    rows: Iterable[dict],
    period_label: str,
) -> bytes:
    """Build an executive PaySplit Admin Payroll Disbursement Report PDF."""
    row_list = list(rows)
    total_inflows = round(
        sum(float(r["amount"]) for r in row_list if r.get("direction") == "inflow" and r.get("status") == "Success"),
        2,
    )
    total_disbursed = round(
        sum(float(r["amount"]) for r in row_list if r.get("direction") != "inflow" and r.get("status") == "Success"),
        2,
    )
    pending_or_failed = sum(1 for r in row_list if r.get("status") in {"Pending", "Failed"})
    completed_splits = sum(
        1 for r in row_list if r.get("direction") != "inflow" and r.get("status") == "Success"
    )

    admin_name = f"{admin_user.get('first_name', '')} {admin_user.get('last_name', '')}".strip() or "PaySplit Admin"
    export_ts = _format_export_ts()
    doc_ref = f"PAYROLL-{utc_now().strftime('%Y%m%d%H%M')}"
    doc_title = "Payroll Disbursement Report"

    pages: list[list[str]] = []
    first_ops: list[str] = []
    y = _draw_branded_header(
        first_ops,
        doc_title=doc_title,
        period_label=period_label,
        export_timestamp=export_ts,
        doc_ref=doc_ref,
    )
    y = _draw_metadata_card(
        first_ops,
        top_y=y,
        left_heading="Report Authority",
        left_lines=[
            ("Prepared By", admin_name),
            ("Admin Email", admin_user.get("email") or "-"),
            ("Currency", "NGN (Nigerian Naira)"),
        ],
        right_heading="Report Scope",
        right_lines=[
            ("Filter Window", period_label),
            ("Total Records", str(len(row_list))),
            ("Attention Items", f"{pending_or_failed} pending / failed"),
        ],
    )
    y = _draw_kpi_strip(
        first_ops,
        top_y=y,
        kpis=[
            ("Total Salary Inflow", f"NGN {total_inflows:,.2f}", SUCCESS_FG),
            ("Total Split Disbursed", f"NGN {total_disbursed:,.2f}", SLATE_DARK),
            ("Net Retained Balance", f"NGN {round(total_inflows - total_disbursed, 2):,.2f}", BRAND_BLUE),
            ("Completed Splits", f"{completed_splits} / {len(row_list)} entries", SLATE_DARK),
        ],
    )

    columns = [
        {"label": "Date", "width": 64.0, "align": "left"},
        {"label": "Employee & Ref", "width": 135.0, "align": "left"},
        {"label": "Destination & Category", "width": 144.0, "align": "left"},
        {"label": "Status", "width": 66.0, "align": "center"},
        {"label": "Amount (NGN)", "width": 90.0, "align": "right"},
    ]
    table_rows = []
    for row in row_list:
        amt = float(row.get("amount") or 0.0)
        is_inflow = row.get("direction") == "inflow"
        signed_amt = f"+{amt:,.2f}" if is_inflow else f"-{amt:,.2f}"
        emp_name = (
            f"{row.get('first_name', '')} {row.get('last_name', '')}".strip()
            or row.get("employeeName")
            or row.get("email")
            or "Employee"
        )
        table_rows.append(
            [
                {"text": str(row.get("created_at", ""))[:10], "color": TEXT_MUTED},
                {
                    "text": emp_name,
                    "subtext": str(row.get("reference", "")),
                    "font": "F2",
                    "color": SLATE_DARK,
                },
                {
                    "text": str(row.get("destination", "")),
                    "subtext": f"{row.get('category', 'General')} * {row.get('destination_type', row.get('type', ''))}",
                    "color": TEXT_BODY,
                },
                {"text": str(row.get("status", "")), "pill": True},
                {
                    "text": signed_amt,
                    "font": "F2",
                    "color": SUCCESS_FG if is_inflow else SLATE_DARK,
                },
            ]
        )

    last_ops, _ = _draw_table_section(
        pages,
        first_ops,
        start_y=y,
        doc_title=doc_title,
        doc_ref=doc_ref,
        columns=columns,
        rows=table_rows,
        empty_title="No payroll transactions match the selected filters",
        empty_subtitle="Adjust your ledger filters or execute a salary run to populate this report.",
    )
    pages.append(last_ops)

    finalized = _finalize_running_footers(
        pages,
        "Generated by PaySplit * Official Admin Payroll Report * support@paysplit.app",
    )
    return _render_text_pages_pdf(finalized)
