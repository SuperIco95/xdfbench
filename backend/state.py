"""In-memory ECU/XDF session state, table decoding, diffing, planning, and AI formatting."""
import hashlib
import re

from xdf import parse, parse_categories

S = {
    "tables": {},
    "orig": b"",
    "work": bytearray(),
    "undo": [],
    "redo": [],
    "rev": 0,
    "name": "",
    "dir": None,
    "cs": False,
    "cat_order": [],
    "ref": None,
    "pinned": set(),
    "_keys": None,
    "_key_by_id": None,
    "_catalog": None,
}


def load(xdf_bytes, orig, work, name, folder, keep_ref=False, keep_pins=False):
    tables, cs = parse(xdf_bytes)
    cat_order = parse_categories(xdf_bytes)
    pinned = {tid for tid in S["pinned"] if tid in tables} if keep_pins else set()
    S.update(
        tables=tables,
        orig=bytes(orig),
        work=bytearray(work),
        undo=[],
        redo=[],
        rev=S["rev"] + 1,
        name=name,
        dir=folder,
        cs=cs,
        cat_order=cat_order,
        ref=S["ref"] if keep_ref else None,
        pinned=pinned,
        _keys=None,
        _key_by_id=None,
        _catalog=None,
    )


def clear():
    S.update(
        tables={},
        orig=b"",
        work=bytearray(),
        undo=[],
        redo=[],
        rev=S["rev"] + 1,
        name="",
        dir=None,
        cs=False,
        cat_order=[],
        ref=None,
        pinned=set(),
        _keys=None,
        _key_by_id=None,
        _catalog=None,
    )


def save():
    (S["dir"] / "working.bin").write_bytes(S["work"])


def table(tid):
    """Accepts an id, a full title or a short name such as KFMIRL (small models mix up hex ids)."""
    if tid in S["tables"]:
        return S["tables"][tid]
    q = str(tid).strip().strip("`'\"").split("|")[0].strip().lower()
    all_ = list(S["tables"].values())
    words = lambda s: s.replace("(", " ").replace(")", " ").split()
    hits = [x for x in all_ if x["id"].lower() == q]
    m = re.fullmatch(r"0?x([0-9a-f]+)", q)
    if not hits and m:
        hits = [x for x in all_ if x["id"].lower().startswith("0x") and int(x["id"], 16) == int(m[1], 16)]
    hits = (
        hits
        or [x for x in all_ if x["title"].lower() == q]
        or [x for x in all_ if words(x["title"].lower())[:1] == words(q)[:1]]
    )
    if len(hits) == 1:
        return hits[0]
    near = hits or [x for x in all_ if q and q in x["title"].lower()]
    raise ValueError(
        f"unknown or ambiguous table {tid}; use one of these ids exactly: {[(x['id'], x['title']) for x in near[:10]]}"
    )


def labels(ax, n, tables=None, buf=None):
    tables = S["tables"] if tables is None else tables
    buf = S["work"] if buf is None else buf
    if ax is None:
        return list(range(n))
    if ax.addr is not None:
        try:
            return [round(ax.value(buf, 0 if ax.rows == 1 else i, i if ax.rows == 1 else 0), 4) for i in range(n)]
        except Exception:
            pass
    elif ax.link in tables:
        z = tables[ax.link]["z"]
        if not z.why and z.rows * z.cols == n:
            return [round(z.value(buf, r, c), 4) for r in range(z.rows) for c in range(z.cols)]
    return (ax.labels + list(range(len(ax.labels), n)))[:n]


def changed_count(t):
    z = t["z"]
    n = 0
    for r in range(z.rows):
        for c in range(z.cols):
            a, b = z.offset(r, c)
            n += S["work"][a:b] != S["orig"][a:b]
    return n


def decode(z, buf):
    """Values, or [] when they could be decoded wrongly."""
    if z.why not in ("", "floating point", "bit flag", "over 16 bits") or (z.why == "over 16 bits" and z.bits > 32):
        return []
    try:
        return [[round(z.value(buf, r, c), 6) for c in range(z.cols)] for r in range(z.rows)]
    except Exception:
        return []


def keys(tables):
    """Match tables between two definitions by title (n-th occurrence for duplicates)."""
    seen, out = {}, {}
    for i, t in tables.items():
        n = seen[t["title"]] = seen.get(t["title"], 0) + 1
        out[(t["title"], n)] = i
    return out


def _main_keys():
    if S["_keys"] is None:
        kmap = keys(S["tables"])
        S["_keys"] = kmap
        S["_key_by_id"] = {tid: k for k, tid in kmap.items()}
    return S["_keys"], S["_key_by_id"]


def _ref_keys(ref, ref_tables):
    if ref_tables is S["tables"]:
        return _main_keys()[0]
    cached = ref.get("_keys")
    if cached is None:
        cached = keys(ref_tables)
        ref["_keys"] = cached
    return cached


def reference(tid):
    ref = S["ref"]
    if not ref:
        return None
    ref_tables = ref["tables"] or S["tables"]
    _, key_by_id = _main_keys()
    key = key_by_id.get(tid)
    if key is None:
        return {"status": "missing in file 2"}
    other = _ref_keys(ref, ref_tables).get(key)
    if other is None:
        return {"status": "missing in file 2"}
    a, t = S["tables"][tid], ref_tables[other]
    z = t["z"]
    va, vb = decode(a["z"], S["work"]), decode(z, ref["bin"])
    if not va or not vb:
        return {"status": "cannot be decoded"}
    x = labels(t["x"], z.cols, ref_tables, ref["bin"])
    y = labels(t["y"], z.rows, ref_tables, ref["bin"])
    if (a["z"].rows, a["z"].cols) != (z.rows, z.cols):
        return {"status": "different size", "x": x, "y": y, "values": vb}
    diff = [[round(p - q, 6) for p, q in zip(r, s)] for r, s in zip(va, vb)]
    axes = x != labels(a["x"], z.cols) or y != labels(a["y"], z.rows)
    cells = sum(d != 0 for r in diff for d in r)
    return {
        "status": "different" if cells or axes else "same",
        "cells": cells,
        "axes_differ": axes,
        "x": x,
        "y": y,
        "values": vb,
        "difference": diff,
    }


def differences():
    out = []
    for i, t in S["tables"].items():
        r = reference(i)
        if r and r["status"] != "same":
            out.append({
                "id": i,
                "title": t["title"],
                "status": r["status"],
                "cells": r.get("cells"),
                "axes_differ": r.get("axes_differ"),
                "max_abs_difference": max(
                    (abs(d) for row in r.get("difference", []) for d in row), default=None
                ),
            })
    return out


def table_range(z):
    """Returns [min, max, step] for editable <= 16-bit axes, cached via z._inv."""
    if z.why or z.bits > 16:
        return None
    try:
        if z._inv is None:
            z.encode(z.f(0))
        ys = z._inv[0] if z._inv else None
        if ys and ys[0] < ys[-1]:
            return [round(ys[0], 6), round(ys[-1], 6), round((ys[-1] - ys[0]) / max(len(ys) - 1, 1), 6)]
    except Exception:
        try:
            z.encode(float(z.f(1 if z.signed else 0)))
            ys = z._inv[0] if z._inv else None
            if ys and ys[0] < ys[-1]:
                return [round(ys[0], 6), round(ys[-1], 6), round((ys[-1] - ys[0]) / max(len(ys) - 1, 1), 6)]
        except Exception:
            pass
    return None


def view(tid):
    t = table(tid)
    tid = t["id"]
    z = t["z"]
    why = z.why
    old, new = decode(z, S["orig"]), decode(z, S["work"])
    if not new:
        why = why or "cannot be decoded"
    rng = table_range(z) if not why and new else None
    def _axis_unit(ax):
        if ax is None:
            return ""
        if ax.unit:
            return ax.unit
        if ax.link in S["tables"]:
            return S["tables"][ax.link]["z"].unit or ""
        return ""
    def _axis_name(ax):
        if ax is None:
            return ""
        if ax.link in S["tables"]:
            return S["tables"][ax.link]["title"] or ""
        return ""
    return {
        "id": tid,
        "title": t["title"],
        "desc": t["desc"],
        "type": t.get("type", "Tables"),
        "cats": t.get("cats", []),
        "unit": z.unit,
        "x_unit": _axis_unit(t["x"]),
        "y_unit": _axis_unit(t["y"]),
        "x_name": _axis_name(t["x"]),
        "y_name": _axis_name(t["y"]),
        "dp": z.dp,
        "math": z.expr,
        "readonly": why,
        "range": rng,
        "x": labels(t["x"], z.cols),
        "y": labels(t["y"], z.rows),
        "old": old,
        "new": new,
        "ref": reference(tid),
    }


def listing():
    diff = {d["id"] for d in differences()}
    pinned = S["pinned"]
    return [
        {
            "differs": i in diff,
            "pinned": i in pinned,
            "id": i,
            "title": t["title"],
            "changed": changed_count(t),
            "readonly": t["z"].why,
            "type": t.get("type", "Tables"),
            "cats": t.get("cats", []),
        }
        for i, t in S["tables"].items()
    ]


def set_pins(pin=None, unpin=None):
    added, removed = [], []
    for ref in pin or []:
        t = table(ref)
        if t["id"] not in S["pinned"]:
            S["pinned"].add(t["id"])
            added.append({"id": t["id"], "title": t["title"]})
    for ref in unpin or []:
        t = table(ref)
        if t["id"] in S["pinned"]:
            S["pinned"].discard(t["id"])
            removed.append({"id": t["id"], "title": t["title"]})
    return {
        "pinned_added": added,
        "pinned_removed": removed,
        "total_pinned": len(S["pinned"]),
        "pinned": [{"id": i, "title": S["tables"][i]["title"]} for i in sorted(S["pinned"]) if i in S["tables"]],
    }


def state_payload():
    return {
        "name": S["name"],
        "rev": S["rev"],
        "xdf_checksum": S["cs"],
        "ref": S["ref"] and S["ref"]["name"],
        "size": len(S["orig"]),
        "sha256": hashlib.sha256(S["orig"]).hexdigest()[:16] if S["orig"] else "",
        "cat_order": S["cat_order"],
        "pinned": sorted(S["pinned"]),
        "tables": listing(),
    }


def plan(changes):
    """Validate everything before touching bytes. Returns preview rows and byte writes."""
    rows, writes = [], {}
    for ch in changes:
        t = table(ch["table_id"])
        z = t["z"]
        for cell in ch["cells"]:
            r, c, v = int(cell["row"]), int(cell["col"]), float(cell["value"])
            if not (0 <= r < z.rows and 0 <= c < z.cols):
                raise ValueError(
                    f"cell [{r},{c}] out of range in {t['title']} "
                    f"(size {z.rows}x{z.cols}; valid 0-based indices: row 0..{z.rows - 1}, col 0..{z.cols - 1})"
                )
            current = z.value(S["work"], r, c)
            data = z.encode(v)
            a, _b = z.offset(r, c)
            for i, byte in enumerate(data):
                if writes.setdefault(a + i, byte) != byte:
                    raise ValueError("conflicting edits to shared bytes")
            result = float(z.f(int.from_bytes(data, "little" if z.little else "big", signed=z.signed)))
            rows.append({
                "table_id": t["id"],
                "title": t["title"],
                "row": r,
                "col": c,
                "current": round(current, 6),
                "requested": v,
                "value": round(result, 6),
                "reason": ch.get("reason", ""),
            })
    return rows, writes


def for_ai(name):
    """Same data as the UI, trimmed to save model context."""
    from backend import docs

    v = view(name)
    v.pop("dp")
    v["pinned"] = v["id"] in S["pinned"]
    short = lambda g: [[round(n, 3) for n in row] for row in g]
    v["rows"] = len(v["new"])
    v["cols"] = len(v["new"][0]) if v["new"] else 0
    if v["old"] == v["new"]:
        v.pop("old")
    else:
        v["old"] = short(v["old"])
    v["new"] = short(v["new"])
    r = v["ref"]
    if r and r["status"] == "same":
        v["ref"] = {"status": "same"}
    elif not r:
        v.pop("ref")
    if not v.get("cats"):
        v.pop("cats", None)
    try:
        doc_ctx = docs.get_table_doc_context(v.get("id", ""), v.get("title", ""))
        if doc_ctx:
            v["doc"] = doc_ctx
    except Exception:
        pass
    return v


def categories_summary():
    """Ordered list of (category, count) for XDFs that define categories."""
    counts = {}
    for t in S["tables"].values():
        for c in t.get("cats", []):
            counts[c] = counts.get(c, 0) + 1
    if not counts:
        return []
    order = {c: i for i, c in enumerate(S["cat_order"])}
    return sorted(counts.items(), key=lambda x: (order.get(x[0], len(order)), x[0]))


def catalog():
    """Short names are easier for small models than hex ids; ids only where a name is not unique."""
    if S["_catalog"] is not None:
        return S["_catalog"]
    short = [(t["title"].split() or [i])[0] for i, t in S["tables"].items()]
    lines = []
    for n, (i, t) in zip(short, S["tables"].items()):
        z = t["z"]
        rng = table_range(z)
        lim = f"{rng[0]:g}..{rng[1]:g} (step {rng[2]:g})" if rng else f"RO:{z.why or 'over 16 bits'}"
        line = (n if short.count(n) == 1 else i) + f"|{t['title'][:60]}|{z.rows}x{z.cols}|{lim}"
        if t.get("cats"):
            line += "|" + ",".join(t["cats"])
        lines.append(line)
    S["_catalog"] = "\n".join(lines)
    return S["_catalog"]

