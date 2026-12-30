"""Export loaded XDF + BIN calibration tables to a multi-sheet Excel (.xlsx) workbook."""
import io
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from backend import state as st

_BAD_SHEET_RE = re.compile(r"[\\/?*\[\]:]")


def _unique_sheet_name(title, tid, used_lower):
    """Sanitize and deduplicate an Excel worksheet title (<= 31 chars)."""
    base = _BAD_SHEET_RE.sub("_", str(title or tid or "Table")).strip(" '") or "Table"
    cand = base[:31].rstrip(" '") or "Table"
    if cand.lower() not in used_lower:
        used_lower.add(cand.lower())
        return cand
    suffix = f"_{str(tid or '').strip()}"
    if len(suffix) < 12:
        cand = (base[: 31 - len(suffix)].rstrip(" '") + suffix) or suffix.lstrip("_")
        if cand.lower() not in used_lower:
            used_lower.add(cand.lower())
            return cand
    n = 2
    while True:
        tag = f" ({n})"
        cand = base[: 31 - len(tag)].rstrip(" '") + tag
        if cand.lower() not in used_lower:
            used_lower.add(cand.lower())
            return cand
        n += 1


def build_workbook_bytes():
    """Build an .xlsx workbook with an Index sheet and one sheet per XDF table."""
    S = st.S
    if not S["orig"] or not S["tables"]:
        raise ValueError("No XDF/BIN file loaded.")

    wb = Workbook()
    idx_ws = wb.active
    idx_ws.title = "Index"

    hdr_font = Font(bold=True, color="FFFFFF")
    hdr_fill = PatternFill("solid", fgColor="1E293B")
    axis_font = Font(bold=True)
    axis_fill = PatternFill("solid", fgColor="E2E8F0")
    mod_fill = PatternFill("solid", fgColor="FEF3C7")
    meta_font = Font(bold=True)
    left_align = Alignment(horizontal="left", vertical="center")

    idx_headers = [
        "#",
        "Sheet",
        "ID",
        "Title",
        "Type",
        "Categories",
        "Size",
        "Unit",
        "Range",
        "Changed",
        "ReadOnly",
        "Description",
    ]
    idx_ws.append(idx_headers)
    for col_i in range(1, len(idx_headers) + 1):
        c = idx_ws.cell(row=1, column=col_i)
        c.font = hdr_font
        c.fill = hdr_fill
        c.alignment = left_align
    idx_ws.freeze_panes = "A2"

    used_lower = {"index"}

    for num, (tid, t) in enumerate(S["tables"].items(), 1):
        z = t["z"]
        sheet_name = _unique_sheet_name(t["title"], tid, used_lower)
        old_vals = st.decode(z, S["orig"])
        new_vals = st.decode(z, S["work"])
        why = z.why or ("" if new_vals else "cannot be decoded")
        rng = st.table_range(z) if not why and new_vals else None
        rng_str = f"{rng[0]:g} .. {rng[1]:g} (step {rng[2]:g})" if rng else (f"RO: {why}" if why else "")
        chg = st.changed_count(t)
        cats_str = ", ".join(t.get("cats", []))

        idx_row = [
            num,
            sheet_name,
            tid,
            t["title"],
            t.get("type", "Tables"),
            cats_str,
            f"{z.rows}x{z.cols}",
            z.unit or "",
            rng_str,
            chg,
            why,
            t.get("desc", ""),
        ]
        idx_ws.append(idx_row)
        link_cell = idx_ws.cell(row=num + 1, column=2)
        esc_name = sheet_name.replace("'", "''")
        link_cell.hyperlink = f"#'{esc_name}'!A1"
        link_cell.font = Font(color="2563EB", underline="single")

        ws = wb.create_sheet(title=sheet_name)
        meta_rows = [
            ("Table ID", tid),
            ("Title", t["title"]),
            ("Type", t.get("type", "Tables")),
            ("Categories", cats_str),
            ("Size", f"{z.rows} x {z.cols}"),
            ("Unit", z.unit or ""),
            ("Math", z.expr or ""),
            ("Range", rng_str),
            ("Changed Cells", chg),
        ]
        if t.get("desc"):
            meta_rows.append(("Description", t["desc"]))

        for r_i, (k, v) in enumerate(meta_rows, 1):
            ck = ws.cell(row=r_i, column=1, value=k)
            ck.font = meta_font
            ws.cell(row=r_i, column=2, value=v)

        row_ptr = len(meta_rows) + 2

        if new_vals:
            x_lbls = st.labels(t["x"], z.cols)
            y_lbls = st.labels(t["y"], z.rows)

            def _write_grid(title_lbl, grid, compare_grid=None):
                nonlocal row_ptr
                hdr = ws.cell(row=row_ptr, column=1, value=title_lbl)
                hdr.font = meta_font
                row_ptr += 1

                corner = ws.cell(row=row_ptr, column=1, value="Y \\ X")
                corner.font = hdr_font
                corner.fill = hdr_fill
                for c_i, xv in enumerate(x_lbls, 2):
                    xc = ws.cell(row=row_ptr, column=c_i, value=xv)
                    xc.font = hdr_font
                    xc.fill = hdr_fill
                row_ptr += 1

                for r_idx, (yv, row_vals) in enumerate(zip(y_lbls, grid)):
                    yc = ws.cell(row=row_ptr, column=1, value=yv)
                    yc.font = axis_font
                    yc.fill = axis_fill
                    for c_idx, val in enumerate(row_vals):
                        vc = ws.cell(row=row_ptr, column=c_idx + 2, value=val)
                        if compare_grid and r_idx < len(compare_grid) and c_idx < len(compare_grid[r_idx]):
                            if val != compare_grid[r_idx][c_idx]:
                                vc.fill = mod_fill
                    row_ptr += 1
                row_ptr += 1

            _write_grid("Current Values", new_vals, compare_grid=old_vals if chg else None)
            if chg and old_vals:
                _write_grid("Original Values", old_vals)
        else:
            ws.cell(row=row_ptr, column=1, value=f"Values unavailable ({why or 'undecodable'})")

        ws.column_dimensions["A"].width = 18
        for c_i in range(2, max(3, z.cols + 2)):
            ws.column_dimensions[get_column_letter(c_i)].width = 13

    idx_widths = [6, 28, 12, 36, 12, 20, 10, 12, 24, 10, 18, 42]
    for c_i, w in enumerate(idx_widths, 1):
        idx_ws.column_dimensions[get_column_letter(c_i)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()

