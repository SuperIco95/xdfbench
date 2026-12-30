"""Export loaded XDF + BIN tables to AI-friendly JSON and diff-import changes selectively."""
import hashlib
import json

from backend import state as st

EXPORT_FORMAT = "xdf-bench-json"
EXPORT_VERSION = 1


def _round_grid(grid):
    return [[round(v, 6) if isinstance(v, float) else v for v in row] for row in grid]


def _encode_bytes(z, val):
    return z.encode(float(val))


def _decode_encoded(z, data):
    raw = int.from_bytes(data, "little" if z.little else "big", signed=z.signed)
    return round(float(z.f(raw)), 6)


def _current_bytes(z, buf, r, c):
    a, b = z.offset(r, c)
    return bytes(buf[a:b])


def build_export_bytes():
    """Serialize all loaded XDF tables and current/original values to UTF-8 JSON bytes."""
    S = st.S
    if not S["orig"] or not S["tables"]:
        raise ValueError("No XDF/BIN file loaded.")

    tables_out = []
    for tid, t in S["tables"].items():
        z = t["z"]
        old_vals = st.decode(z, S["orig"])
        new_vals = st.decode(z, S["work"])
        why = z.why or ("" if new_vals else "cannot be decoded")
        rng = st.table_range(z) if not why and new_vals else None
        chg = st.changed_count(t)

        entry = {
            "id": tid,
            "title": t["title"],
            "type": t.get("type", "Tables"),
            "cats": t.get("cats", []),
            "rows": z.rows,
            "cols": z.cols,
            "unit": z.unit or "",
            "math": z.expr or "",
            "range": rng,
            "readonly": why or None,
            "changed": chg,
        }
        if t.get("desc"):
            entry["desc"] = t["desc"]
        if new_vals:
            entry["x"] = [round(v, 6) if isinstance(v, float) else v for v in st.labels(t["x"], z.cols)]
            entry["y"] = [round(v, 6) if isinstance(v, float) else v for v in st.labels(t["y"], z.rows)]
            entry["values"] = _round_grid(new_vals)
            if chg and old_vals:
                entry["original"] = _round_grid(old_vals)
        tables_out.append(entry)

    payload = {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "bin": S["name"],
        "size": len(S["orig"]),
        "sha256": hashlib.sha256(S["orig"]).hexdigest()[:16],
        "table_count": len(tables_out),
        "tables": tables_out,
    }
    return json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")


def _extract_requests(data):
    """Normalize either a full export JSON or a compact patch JSON into (meta, requests)."""
    if not isinstance(data, dict) and not isinstance(data, list):
        raise ValueError("JSON root must be an object or array.")

    meta = {"source_bin": "", "source_sha256": "", "format": "patch"}
    requests = []

    if isinstance(data, dict):
        meta["source_bin"] = str(data.get("bin") or "")
        meta["source_sha256"] = str(data.get("sha256") or "")

        if isinstance(data.get("tables"), list):
            meta["format"] = "full"
            for entry in data["tables"]:
                if not isinstance(entry, dict):
                    continue
                tid = entry.get("id") or entry.get("table_id") or entry.get("title")
                grid = entry.get("values")
                if tid and isinstance(grid, list):
                    requests.append({"ref": str(tid), "mode": "grid", "values": grid, "reason": str(entry.get("reason") or "")})
            return meta, requests

        if isinstance(data.get("changes"), list):
            raw_list = data["changes"]
        else:
            raise ValueError("Unsupported JSON format. Expected 'tables' (full export) or 'changes' (patch).")
    else:
        raw_list = data

    # Parse patch list: supports grouped {table_id/id, cells:[...]} or flat {id/table_id, r/row, c/col, new/value}
    grouped = {}
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        tid = item.get("table_id") or item.get("id") or item.get("title")
        if not tid:
            continue
        tid_s = str(tid)
        if isinstance(item.get("cells"), list):
            g = grouped.setdefault(tid_s, {"ref": tid_s, "mode": "cells", "cells": [], "reason": str(item.get("reason") or "")})
            if item.get("reason") and not g["reason"]:
                g["reason"] = str(item["reason"])
            for cell in item["cells"]:
                if not isinstance(cell, dict):
                    continue
                r = cell.get("row", cell.get("r"))
                c = cell.get("col", cell.get("c"))
                v = cell.get("value", cell.get("new"))
                if r is None or c is None or v is None:
                    continue
                old = cell.get("old", cell.get("current"))
                g["cells"].append({"row": int(r), "col": int(c), "value": float(v), "old": float(old) if old is not None else None})
        elif any(k in item for k in ("value", "new")):
            r = item.get("row", item.get("r"))
            c = item.get("col", item.get("c"))
            v = item.get("value", item.get("new"))
            if r is None or c is None or v is None:
                continue
            g = grouped.setdefault(tid_s, {"ref": tid_s, "mode": "cells", "cells": [], "reason": str(item.get("reason") or "")})
            old = item.get("old", item.get("current"))
            g["cells"].append({"row": int(r), "col": int(c), "value": float(v), "old": float(old) if old is not None else None})
    requests = list(grouped.values())
    return meta, requests


def _build_diff(data, only_ids=None):
    S = st.S
    if not S["orig"] or not S["tables"]:
        raise ValueError("No XDF/BIN file loaded.")

    meta, requests = _extract_requests(data)
    cur_sha = hashlib.sha256(S["orig"]).hexdigest()[:16]
    sha_mismatch = bool(meta["source_sha256"] and meta["source_sha256"] != cur_sha)
    allow = set(only_ids) if only_ids is not None else None

    tables_diff = []
    skipped = []
    plan_changes = []

    for req in requests:
        try:
            t = st.table(req["ref"])
        except Exception:
            skipped.append({"ref": req["ref"], "reason": "table not found"})
            continue

        tid = t["id"]
        if allow is not None and tid not in allow:
            continue

        z = t["z"]
        if z.why:
            skipped.append({"ref": tid, "title": t["title"], "reason": f"read-only: {z.why}"})
            continue

        x_lbls = st.labels(t["x"], z.cols)
        y_lbls = st.labels(t["y"], z.rows)
        changed_cells = []
        plan_cells = []
        old_mismatches = 0

        if req["mode"] == "grid":
            grid = req["values"]
            if len(grid) != z.rows or any(not isinstance(row, list) or len(row) != z.cols for row in grid):
                skipped.append({"ref": tid, "title": t["title"], "reason": f"size mismatch (expected {z.rows}x{z.cols})"})
                continue
            for r in range(z.rows):
                for c in range(z.cols):
                    v = float(grid[r][c])
                    enc = _encode_bytes(z, v)
                    cur_b = _current_bytes(z, S["work"], r, c)
                    if enc == cur_b:
                        continue
                    cur_v = round(float(z.value(S["work"], r, c)), 6)
                    new_v = _decode_encoded(z, enc)
                    changed_cells.append({
                        "row": r,
                        "col": c,
                        "y": y_lbls[r],
                        "x": x_lbls[c],
                        "current": cur_v,
                        "requested": round(v, 6),
                        "value": new_v,
                    })
                    plan_cells.append({"row": r, "col": c, "value": v})
        else:
            for cell in req["cells"]:
                r, c, v = cell["row"], cell["col"], cell["value"]
                if not (0 <= r < z.rows and 0 <= c < z.cols):
                    raise ValueError(f"cell [{r},{c}] out of range in {t['title']} ({z.rows}x{z.cols})")
                enc = _encode_bytes(z, v)
                cur_b = _current_bytes(z, S["work"], r, c)
                if enc == cur_b:
                    continue
                cur_v = round(float(z.value(S["work"], r, c)), 6)
                new_v = _decode_encoded(z, enc)
                mismatch = False
                if cell.get("old") is not None:
                    old_enc = _encode_bytes(z, cell["old"])
                    if old_enc != cur_b:
                        mismatch = True
                        old_mismatches += 1
                changed_cells.append({
                    "row": r,
                    "col": c,
                    "y": y_lbls[r],
                    "x": x_lbls[c],
                    "current": cur_v,
                    "requested": round(v, 6),
                    "value": new_v,
                    "old_mismatch": mismatch,
                })
                plan_cells.append({"row": r, "col": c, "value": v})

        if changed_cells:
            tables_diff.append({
                "id": tid,
                "title": t["title"],
                "size": f"{z.rows}x{z.cols}",
                "unit": z.unit or "",
                "count": len(changed_cells),
                "old_mismatches": old_mismatches,
                "reason": req.get("reason", ""),
                "cells": changed_cells,
            })
            plan_changes.append({"table_id": tid, "cells": plan_cells, "reason": req.get("reason", "JSON import")})

    return {
        "rev": S["rev"],
        "format": meta["format"],
        "source_bin": meta["source_bin"],
        "source_sha256": meta["source_sha256"],
        "current_sha256": cur_sha,
        "sha256_mismatch": sha_mismatch,
        "tables": tables_diff,
        "total_cells": sum(t["count"] for t in tables_diff),
        "skipped": skipped,
    }, plan_changes


def preview_import(payload):
    data = payload.get("data")
    if data is None:
        raise ValueError("Missing JSON 'data' payload.")
    diff, _ = _build_diff(data)
    return diff


def apply_import(payload):
    S = st.S
    if payload.get("rev") != S["rev"]:
        raise RuntimeError("STALE_REV")
    data = payload.get("data")
    table_ids = payload.get("table_ids")
    if data is None:
        raise ValueError("Missing JSON 'data' payload.")
    if not isinstance(table_ids, list) or not table_ids:
        raise ValueError("Select at least one table to apply.")

    _, plan_changes = _build_diff(data, only_ids=table_ids)
    if not plan_changes:
        return st.state_payload()

    _, writes = st.plan(plan_changes)
    S["undo"] = (S["undo"] + [bytes(S["work"])])[-50:]
    S["redo"] = []
    for a, b in writes.items():
        S["work"][a] = b
    S["rev"] += 1
    st.save()
    return st.state_payload()

