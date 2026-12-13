import html
from typing import Iterable

_STATUS_TONES = {
    "approved": ("#ECFDF3", "#027A48", "#D1FADF"),
    "success": ("#ECFDF3", "#027A48", "#D1FADF"),
    "completed": ("#ECFDF3", "#027A48", "#D1FADF"),
    "resolved": ("#ECFDF3", "#027A48", "#D1FADF"),
    "active": ("#ECFDF3", "#027A48", "#D1FADF"),
    "pending": ("#FFFAEB", "#B54708", "#FEF0C7"),
    "pending review": ("#FFFAEB", "#B54708", "#FEF0C7"),
    "partially completed": ("#FFFAEB", "#B54708", "#FEF0C7"),
    "in progress": ("#EFF8FF", "#0B5A91", "#D1E9FF"),
    "rejected": ("#FEF3F2", "#B42318", "#FECDCA"),
    "failed": ("#FEF3F2", "#B42318", "#FECDCA"),
    "action required": ("#FEF3F2", "#B42318", "#FECDCA"),
    "reverification required": ("#FEF3F2", "#B42318", "#FECDCA"),
}


def _status_colors(label: str) -> tuple[str, str, str]:
    return _STATUS_TONES.get(
        (label or "").strip().lower(),
        ("#EFF8FF", "#0B5A91", "#D1E9FF"),
    )


def _format_currency_ngn(value: float | int | str) -> str:
    try:
        num = float(value or 0)
    except (TypeError, ValueError):
        num = 0.0
    return f"₦{num:,.2f}"


def render_email_layout(
    *,
    category: str,
    heading: str,
    preheader: str,
    greeting: str,
    paragraphs: Iterable[str],
    status_badge: str | None = None,
    otp_code: str | None = None,
    otp_note: str | None = None,
    detail_rows: list[tuple[str, str]] | None = None,
    breakdown_title: str = "Split Execution Breakdown",
    breakdown_rows: list[dict] | None = None,
    cta_label: str | None = None,
    cta_url: str | None = None,
    security_note: str | None = None,
    support_email: str = "support@paysplit.app",
) -> tuple[str, str]:
    """Render an executive-grade, email-client-safe HTML body and plain-text companion."""
    clean_paragraphs = [p.strip() for p in paragraphs if p and p.strip()]
    clean_details = [(str(k).strip(), str(v).strip()) for k, v in (detail_rows or []) if k]
    clean_breakdown = list(breakdown_rows or [])

    safe_category = html.escape(category.strip() or "Notification")
    safe_heading = html.escape(heading.strip())
    safe_preheader = html.escape((preheader or heading).strip())
    safe_greeting = html.escape(greeting.strip())
    safe_support = html.escape(support_email)

    status_html = ""
    if status_badge and status_badge.strip():
        bg, fg, border = _status_colors(status_badge)
        status_html = (
            f'<div style="margin:0 0 12px;">'
            f'<span style="display:inline-block;padding:4px 10px;border-radius:999px;'
            f'background:{bg};color:{fg};border:1px solid {border};font-size:11px;'
            f'font-weight:600;letter-spacing:0.02em;">{html.escape(status_badge.strip())}</span>'
            f"</div>"
        )

    paragraphs_html = "".join(
        f'<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#475467;">{html.escape(p)}</p>'
        for p in clean_paragraphs
    )

    otp_html = ""
    if otp_code:
        safe_code = html.escape(str(otp_code).strip())
        safe_otp_note = html.escape((otp_note or "This code expires in 15 minutes.").strip())
        otp_html = (
            '<div style="margin:18px 0 20px;padding:18px 20px;background:#F2F8FD;'
            'border:1px solid #D1E9FF;border-radius:10px;text-align:center;">'
            f'<div style="font-family:\'SFMono-Regular\',Consolas,monospace;font-size:30px;'
            f'font-weight:700;letter-spacing:8px;color:#0B3F6C;">{safe_code}</div>'
            f'<p style="margin:8px 0 0;font-size:12px;color:#475467;">{safe_otp_note}</p>'
            "</div>"
        )

    details_html = ""
    if clean_details:
        row_trs = []
        for idx, (label, value) in enumerate(clean_details):
            border_top = "border-top:1px solid #EAECF0;" if idx > 0 else ""
            row_trs.append(
                f'<tr>'
                f'<td style="padding:10px 14px;{border_top}font-size:13px;color:#667085;">{html.escape(label)}</td>'
                f'<td align="right" style="padding:10px 14px;{border_top}font-size:13px;font-weight:600;'
                f'color:#101828;font-variant-numeric:tabular-nums;">{html.escape(value)}</td>'
                f"</tr>"
            )
        details_html = (
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
            'style="margin:16px 0 20px;background:#F8FAFC;border:1px solid #EAECF0;'
            'border-radius:10px;border-collapse:separate;overflow:hidden;">'
            f'{"".join(row_trs)}'
            "</table>"
        )

    breakdown_html = ""
    if clean_breakdown:
        item_trs = []
        for item in clean_breakdown:
            dest = html.escape(str(item.get("destinationLabel") or item.get("destination") or "Destination"))
            rule_name = html.escape(str(item.get("ruleName") or item.get("method") or "Split Rule"))
            item_status = str(item.get("status") or "Success")
            _, status_fg, _ = _status_colors(item_status)
            amt_raw = item.get("allocatedAmount") if item.get("allocatedAmount") is not None else item.get("amount", 0)
            amt_str = html.escape(_format_currency_ngn(amt_raw))
            item_trs.append(
                "<tr>"
                f'<td style="padding:10px 12px;border-top:1px solid #EAECF0;font-size:12px;color:#101828;">'
                f'<div style="font-weight:600;">{dest}</div>'
                f'<div style="font-size:11px;color:#667085;">{rule_name}</div>'
                "</td>"
                f'<td align="center" style="padding:10px 8px;border-top:1px solid #EAECF0;font-size:11px;'
                f'font-weight:600;color:{status_fg};white-space:nowrap;">{html.escape(item_status)}</td>'
                f'<td align="right" style="padding:10px 12px;border-top:1px solid #EAECF0;font-size:12px;'
                f'font-weight:600;color:#101828;font-variant-numeric:tabular-nums;white-space:nowrap;">{amt_str}</td>'
                "</tr>"
            )
        breakdown_html = (
            '<div style="margin:18px 0 20px;">'
            f'<p style="margin:0 0 8px;font-size:12px;font-weight:600;letter-spacing:0.03em;'
            f'text-transform:uppercase;color:#475467;">{html.escape(breakdown_title)}</p>'
            '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
            'style="background:#FFFFFF;border:1px solid #EAECF0;border-radius:10px;border-collapse:separate;overflow:hidden;">'
            '<tr style="background:#F9FAFB;">'
            '<th align="left" style="padding:9px 12px;font-size:11px;font-weight:600;color:#667085;">Destination</th>'
            '<th align="center" style="padding:9px 8px;font-size:11px;font-weight:600;color:#667085;">Status</th>'
            '<th align="right" style="padding:9px 12px;font-size:11px;font-weight:600;color:#667085;">Amount</th>'
            "</tr>"
            f'{"".join(item_trs)}'
            "</table>"
            "</div>"
        )

    cta_html = ""
    if cta_label and cta_url:
        safe_cta_label = html.escape(cta_label.strip())
        safe_cta_url = html.escape(cta_url.strip())
        cta_html = (
            '<div style="margin:22px 0 14px;">'
            '<table role="presentation" cellspacing="0" cellpadding="0">'
            "<tr>"
            '<td style="border-radius:8px;background:#33A7F5;">'
            f'<a href="{safe_cta_url}" style="display:inline-block;padding:12px 22px;'
            f'font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">'
            f"{safe_cta_label}</a>"
            "</td>"
            "</tr>"
            "</table>"
            '<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#667085;word-break:break-all;">'
            f'Or copy this link into your browser: <a href="{safe_cta_url}" style="color:#0B5A91;text-decoration:underline;">{safe_cta_url}</a>'
            "</p>"
            "</div>"
        )

    security_html = ""
    if security_note and security_note.strip():
        security_html = (
            '<p style="margin:14px 0 0;padding-top:14px;border-top:1px solid #F2F4F7;'
            f'font-size:12px;line-height:1.5;color:#667085;">{html.escape(security_note.strip())}</p>'
        )

    html_body = f"""\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{safe_heading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#101828;">
    <div style="display:none;font-size:1px;color:#F8FAFC;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
      {safe_preheader}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#FFFFFF;border:1px solid #EAECF0;border-radius:12px;border-collapse:separate;overflow:hidden;">
            <tr>
              <td style="padding:20px 28px;background:#FFFFFF;border-bottom:1px solid #EAECF0;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td align="left" style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#101828;">
                      <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#33A7F5;margin-right:8px;vertical-align:middle;"></span>PaySplit
                    </td>
                    <td align="right">
                      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#EFF8FF;color:#0B5A91;font-size:11px;font-weight:600;white-space:nowrap;">{safe_category}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                {status_html}
                <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;color:#101828;">{safe_heading}</h1>
                <p style="margin:0 0 14px;font-size:15px;font-weight:600;line-height:1.5;color:#101828;">{safe_greeting}</p>
                {paragraphs_html}
                {otp_html}
                {details_html}
                {breakdown_html}
                {cta_html}
                {security_html}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#F9FAFB;border-top:1px solid #EAECF0;">
                <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#475467;">&copy; 2026 PaySplit &middot; Automated System Notification</p>
                <p style="margin:0;font-size:11px;line-height:1.5;color:#667085;">
                  Questions? Reach us at <a href="mailto:{safe_support}" style="color:#0B5A91;text-decoration:none;">{safe_support}</a>.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    text_lines = [
        f"PaySplit | {category.strip()}",
        "=" * 44,
        heading.strip(),
        "",
        greeting.strip(),
        "",
    ]
    if status_badge:
        text_lines.extend([f"Status: {status_badge.strip()}", ""])
    for para in clean_paragraphs:
        text_lines.extend([para, ""])
    if otp_code:
        text_lines.extend(
            [
                f"Verification Code: {str(otp_code).strip()}",
                (otp_note or "This code expires in 15 minutes.").strip(),
                "",
            ]
        )
    if clean_details:
        for label, value in clean_details:
            text_lines.append(f"- {label}: {value}")
        text_lines.append("")
    if clean_breakdown:
        text_lines.append(f"{breakdown_title}:")
        for item in clean_breakdown:
            dest = str(item.get("destinationLabel") or item.get("destination") or "Destination")
            item_status = str(item.get("status") or "Success")
            amt_raw = item.get("allocatedAmount") if item.get("allocatedAmount") is not None else item.get("amount", 0)
            text_lines.append(f"  * {dest}: {_format_currency_ngn(amt_raw)} ({item_status})")
        text_lines.append("")
    if cta_label and cta_url:
        text_lines.extend([f"{cta_label.strip()}: {cta_url.strip()}", ""])
    if security_note and security_note.strip():
        text_lines.extend([security_note.strip(), ""])
    text_lines.extend(
        [
            "---",
            f"© 2026 PaySplit • Support: {support_email}",
        ]
    )

    return html_body, "\n".join(text_lines)
