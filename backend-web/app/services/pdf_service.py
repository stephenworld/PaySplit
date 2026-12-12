from typing import Iterable

from .. import config


def _ascii_text(value: object) -> str:
    text = str(value if value is not None else "")
    replacements = {
        "₦": "NGN ",
        "—": "-",
        "–": "-",
        "•": "*",
        "’": "'",
        "‘": "'",
        "“": '"',
        "”": '"',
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


def _render_text_pages_pdf(pages_ops: list[list[str]]) -> bytes:
    """Assemble valid multi-page A4 PDF-1.4 bytes with exact byte-offset xref table."""
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages placeholder, 3: Regular Font, 4: Bold Font
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(b"")  # placeholder for 2 0 obj
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    objects.append(
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n"
    )

    page_obj_nums: list[int] = []
    next_obj_num = 5
    for ops in pages_ops:
        stream_str = "\n".join(ops) + "\n"
        stream_bytes = stream_str.encode("latin-1")
        content_num = next_obj_num
        page_num = next_obj_num + 1
        next_obj_num += 2

        objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode(
                "latin-1"
            )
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


def _draw_line_cmd(x: int, y: int, font: str, size: int, text: str) -> str:
    return f"BT /{font} {size} Tf {x} {y} Td ({_pdf_escape(text)}) Tj ET"


def build_statement_pdf(
    *,
    user: dict,
    rows: Iterable[dict],
    period_label: str,
) -> bytes:
    """Build an authoritative PaySplit PDF account statement."""
    row_list = list(rows)
    total_inflows = round(
        sum(
            float(r["amount"])
            for r in row_list
            if r["direction"] == "inflow" and r["status"] == "Success"
        ),
        2,
    )
    total_outflows = round(
        sum(
            float(r["amount"])
            for r in row_list
            if r["direction"] != "inflow" and r["status"] == "Success"
        ),
        2,
    )
    net_total = round(total_inflows - total_outflows, 2)

    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip()
    account_number = (
        user.get("account_number")
        or config.PAYSTACK_SHARED_ACCOUNT_NUMBER
        or "Paystack Checkout"
    )
    bank_name = (
        user.get("bank_name")
        or config.PAYSTACK_SHARED_BANK_NAME
        or "Paystack Checkout"
    )

    pages: list[list[str]] = []
    first_page: list[str] = [
        _draw_line_cmd(42, 795, "F2", 18, "PaySplit Account Statement"),
        _draw_line_cmd(42, 775, "F1", 10, f"Account Holder: {full_name} ({user.get('email', '')})"),
        _draw_line_cmd(42, 760, "F1", 10, f"Salary Account: {account_number} | {bank_name}"),
        _draw_line_cmd(42, 745, "F1", 10, f"Statement Period / Filter: {period_label}"),
        _draw_line_cmd(
            42,
            722,
            "F2",
            10,
            (
                f"Reconciled Summary: Inflows NGN {total_inflows:,.2f}  |  "
                f"Outflows NGN {total_outflows:,.2f}  |  Net NGN {net_total:,.2f}  |  "
                f"Entries: {len(row_list)}"
            ),
        ),
        "0.8 w 42 710 m 553 710 l S",
        _draw_line_cmd(42, 692, "F2", 9, "Date                Reference             Destination                     Status       Amount (NGN)"),
        "0.5 w 42 686 m 553 686 l S",
    ]

    y = 668
    current_ops = first_page
    if not row_list:
        current_ops.append(
            _draw_line_cmd(42, y, "F1", 10, "No transactions match the selected statement period or filters.")
        )
    else:
        for row in row_list:
            if y < 60:
                pages.append(current_ops)
                current_ops = [
                    _draw_line_cmd(42, 795, "F2", 12, "PaySplit Account Statement (Continued)"),
                    _draw_line_cmd(42, 773, "F2", 9, "Date                Reference             Destination                     Status       Amount (NGN)"),
                    "0.5 w 42 767 m 553 767 l S",
                ]
                y = 749

            date_str = str(row.get("created_at", ""))[:10]
            ref = str(row.get("reference", ""))[:20]
            dest = str(row.get("destination", ""))[:30]
            status = str(row.get("status", ""))[:11]
            amt = float(row.get("amount", 0))
            signed_amt = f"+{amt:,.2f}" if row.get("direction") == "inflow" else f"-{amt:,.2f}"

            line = f"{date_str:<12}  {ref:<20}  {dest:<30}  {status:<11}  {signed_amt:>13}"
            current_ops.append(_draw_line_cmd(42, y, "F1", 8, line))
            y -= 16

    pages.append(current_ops)
    return _render_text_pages_pdf(pages)


def build_receipt_pdf(*, user: dict, txn: dict, rule_name: str = "") -> bytes:
    """Build a single-transaction authoritative PDF receipt."""
    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip()
    source_label = (
        "External Employer / Inflow"
        if txn.get("direction") == "inflow"
        else f"PaySplit Salary Account ({user.get('account_number') or 'Main'})"
    )
    fee_amount = float(txn.get("feeAmount") or 0.0)
    ops = [
        _draw_line_cmd(48, 785, "F2", 18, "PaySplit Transaction Receipt"),
        _draw_line_cmd(48, 764, "F1", 10, f"Issued for: {full_name} ({user.get('email', '')})"),
        "0.8 w 48 752 m 547 752 l S",
        _draw_line_cmd(48, 722, "F2", 16, f"Amount: NGN {float(txn['amount']):,.2f}"),
        _draw_line_cmd(48, 700, "F2", 11, f"Status: {txn['status']}"),
        _draw_line_cmd(48, 670, "F1", 10, f"Settlement Reference: {txn['reference']}"),
        _draw_line_cmd(48, 650, "F1", 10, f"Provider Reference:   {txn.get('providerRef') or 'N/A'}"),
        _draw_line_cmd(48, 630, "F1", 10, f"Transaction Type:     {txn.get('destinationType', txn.get('type', ''))}"),
        _draw_line_cmd(48, 610, "F1", 10, f"Category:             {txn.get('category', '')}"),
        _draw_line_cmd(48, 590, "F1", 10, f"Source:               {source_label}"),
        _draw_line_cmd(48, 570, "F1", 10, f"Destination:          {txn.get('destination', '')}"),
        _draw_line_cmd(48, 550, "F1", 10, f"Timestamp:            {txn.get('timestamp') or txn.get('date', '')}"),
        _draw_line_cmd(48, 530, "F1", 10, f"Applicable Fee:       NGN {fee_amount:,.2f}"),
    ]
    if rule_name:
        ops.append(_draw_line_cmd(48, 510, "F1", 10, f"Linked Split Rule:    {rule_name}"))
    ops.extend(
        [
            "0.5 w 48 470 m 547 470 l S",
            _draw_line_cmd(48, 450, "F1", 9, "This receipt reflects the authoritative PaySplit ledger record."),
        ]
    )
    return _render_text_pages_pdf([ops])
