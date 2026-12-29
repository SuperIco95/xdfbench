"""Indexed PDF and JSON ECU documentation backed by SQLite FTS5."""
import json
import re
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path

from backend.paths import DOCS_DB, DOCS_DIR, SESS

_JSON_CACHE = {}
_JSON_CACHE_LOCK = threading.Lock()
_OVERVIEW_KEYS = ("search_index", "topics", "glossary", "aliases", "architecture_summary", "structural_findings", "overlaps")
_DEF_LIST_KEYS = ("map_definitions", "constant_definitions", "table_definitions", "tables", "constants", "scalars", "flags")


def _invalidate_json_cache(name=None):
    with _JSON_CACHE_LOCK:
        if name is None:
            _JSON_CACHE.clear()
        else:
            for k in [k for k in _JSON_CACHE if k[0] == name]:
                _JSON_CACHE.pop(k, None)


def docs_conn():
    SESS.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DOCS_DB)
    con.execute(
        "CREATE TABLE IF NOT EXISTS doc_meta("
        "name TEXT PRIMARY KEY, pages INTEGER, size INTEGER, updated INTEGER, "
        "display_name TEXT, enabled INTEGER DEFAULT 1, kind TEXT DEFAULT 'pdf')"
    )
    con.execute(
        "CREATE VIRTUAL TABLE IF NOT EXISTS doc_pages USING fts5(name UNINDEXED, page UNINDEXED, text)"
    )
    cols = {r[1] for r in con.execute("PRAGMA table_info(doc_meta)").fetchall()}
    if "display_name" not in cols:
        con.execute("ALTER TABLE doc_meta ADD COLUMN display_name TEXT")
    if "enabled" not in cols:
        con.execute("ALTER TABLE doc_meta ADD COLUMN enabled INTEGER DEFAULT 1")
    if "kind" not in cols:
        con.execute("ALTER TABLE doc_meta ADD COLUMN kind TEXT DEFAULT 'pdf'")
    return con


def doc_kind_of(name, stored_kind=None):
    if stored_kind in ("pdf", "json"):
        return stored_kind
    return "json" if str(name).lower().endswith(".json") else "pdf"


def list_docs():
    with closing(docs_conn()) as con:
        rows = con.execute(
            "SELECT name, pages, size, updated, display_name, enabled, kind FROM doc_meta ORDER BY updated DESC"
        ).fetchall()
    return [
        {
            "name": r[0],
            "pages": r[1],
            "size": r[2],
            "updated": r[3],
            "display_name": r[4] or r[0],
            "enabled": bool(1 if r[5] is None else r[5]),
            "kind": doc_kind_of(r[0], r[6]),
        }
        for r in rows
    ]


def safe_doc_name(raw, default_ext=".pdf"):
    name = Path(str(raw or ("document" + default_ext))).name
    name = re.sub(r"[^a-zA-Z0-9._ -]+", "_", name).strip() or ("document" + default_ext)
    if not name.lower().endswith((".pdf", ".json")):
        name += default_ext
    return name


_UMLAUT_MAP = str.maketrans({"a": "ä", "o": "ö", "u": "ü", "A": "Ä", "O": "Ö", "U": "Ü"})
_BROKEN_UMLAUT_RE = re.compile(r"¨\s*([aouAOU])")
_INLINE_UMLAUT_RE = re.compile(r"([aouAOU])\u0308")


def _normalize_pdf_text(txt):
    """Fix common LaTeX/Vivace broken umlauts and clean whitespace."""
    if not txt:
        return ""
    txt = _BROKEN_UMLAUT_RE.sub(lambda m: m.group(1).translate(_UMLAUT_MAP), txt)
    txt = _INLINE_UMLAUT_RE.sub(lambda m: m.group(1).translate(_UMLAUT_MAP), txt)
    txt = txt.replace("\r\n", "\n").replace("\r", "\n")
    return txt.strip()


def _extract_pdf_outline_map(reader):
    """Map 1-based PDF page numbers to bookmark/section titles from the PDF outline."""
    out = {}

    def walk(items):
        for item in items or []:
            if isinstance(item, list):
                walk(item)
                continue
            try:
                title = re.sub(r"\s+", " ", str(getattr(item, "title", "") or "")).strip()
                if not title:
                    continue
                pnum = reader.get_destination_page_number(item) + 1
                if pnum >= 1:
                    bucket = out.setdefault(pnum, [])
                    if title not in bucket:
                        bucket.append(title)
            except Exception:
                continue

    try:
        walk(reader.outline)
    except Exception:
        return {}
    return out


def _detect_repeated_margin_lines(page_lines_list, min_pages=10, threshold=0.4):
    """Find header/footer lines repeated across a large fraction of PDF pages."""
    from collections import Counter

    n = len(page_lines_list)
    if n < min_pages:
        return set(), set()
    hdr_cnt = Counter()
    ftr_cnt = Counter()
    for lines in page_lines_list:
        if not lines:
            continue
        for ln in set(lines[:6]):
            if len(ln) >= 5 and not ln.isdigit():
                hdr_cnt[ln] += 1
        for ln in set(lines[-3:]):
            if len(ln) >= 5 and not ln.isdigit():
                ftr_cnt[ln] += 1
    cutoff = max(min_pages // 2, int(n * threshold))
    headers = {ln for ln, c in hdr_cnt.items() if c >= cutoff}
    footers = {ln for ln, c in ftr_cnt.items() if c >= cutoff}
    return headers, footers


def _strip_margin_lines(lines, headers, footers):
    if not lines or (not headers and not footers):
        return lines
    limit_start = min(len(lines), 8)
    cleaned_head = [ln for ln in lines[:limit_start] if ln not in headers]
    body = lines[limit_start:]
    merged = cleaned_head + body
    if footers and merged:
        tail_len = min(len(merged), 4)
        head_part = merged[:-tail_len] if tail_len < len(merged) else []
        tail_part = [ln for ln in merged[-tail_len:] if ln not in footers]
        merged = head_part + tail_part
    return merged


def index_pdf_file(pdf_path):
    from pypdf import PdfReader

    reader = PdfReader(str(pdf_path))
    name = pdf_path.name
    size = pdf_path.stat().st_size
    pages = len(reader.pages)
    outline_map = _extract_pdf_outline_map(reader)
    raw_lines = []
    for pg in reader.pages:
        try:
            txt = _normalize_pdf_text(pg.extract_text() or "")
        except Exception:
            txt = ""
        raw_lines.append([ln.strip() for ln in txt.splitlines() if ln.strip()])
    headers, footers = _detect_repeated_margin_lines(raw_lines)
    with closing(docs_conn()) as con:
        prev = con.execute("SELECT display_name, enabled FROM doc_meta WHERE name=?", (name,)).fetchone()
        disp = prev[0] if prev and prev[0] else name
        en = prev[1] if prev and prev[1] is not None else 1
        con.execute("DELETE FROM doc_pages WHERE name=?", (name,))
        con.execute("DELETE FROM doc_meta WHERE name=?", (name,))
        batch = []
        for i, lines in enumerate(raw_lines, 1):
            cleaned = _strip_margin_lines(lines, headers, footers)
            body = "\n".join(cleaned).strip()
            sections = outline_map.get(i)
            if sections:
                sec_hdr = "[Section: " + " | ".join(sections[:4]) + "]"
                txt = (sec_hdr + "\n" + body) if body else sec_hdr
            else:
                txt = body
            if txt:
                batch.append((name, i, txt))
            if len(batch) >= 50:
                con.executemany("INSERT INTO doc_pages(name,page,text) VALUES(?,?,?)", batch)
                batch.clear()
        if batch:
            con.executemany("INSERT INTO doc_pages(name,page,text) VALUES(?,?,?)", batch)
        con.execute(
            "INSERT INTO doc_meta(name,pages,size,updated,display_name,enabled,kind) VALUES(?,?,?,?,?,?,?)",
            (name, pages, size, int(time.time() * 1000), disp, en, "pdf"),
        )
        con.commit()
    return pages


def chunk_json_data(data, max_chars=3500):
    """Split JSON into searchable whole-object chunks for FTS5 without cutting records mid-field."""
    chunks = []
    buf = []
    size = 0

    def flush():
        nonlocal buf, size
        if buf:
            chunks.append("\n".join(buf))
            buf = []
            size = 0

    def push_atomic(piece):
        """Pack complete pieces up to max_chars; keep oversized single records intact."""
        nonlocal size
        if len(piece) > max_chars:
            flush()
            chunks.append(piece)
            return
        if buf and size + len(piece) + 1 > max_chars:
            flush()
        buf.append(piece)
        size += len(piece) + 1

    if isinstance(data, dict):
        for k, v in data.items():
            if isinstance(v, list):
                if not v:
                    push_atomic(f"{k}: []")
                else:
                    for i, item in enumerate(v):
                        push_atomic(f"{k}[{i}]: {json.dumps(item, ensure_ascii=False)}")
            elif isinstance(v, dict):
                piece = f"{k}: {json.dumps(v, ensure_ascii=False)}"
                if len(piece) > max_chars:
                    for sk, sv in v.items():
                        push_atomic(f"{k}.{sk}: {json.dumps(sv, ensure_ascii=False)}")
                else:
                    push_atomic(piece)
            else:
                push_atomic(f"{k}: {json.dumps(v, ensure_ascii=False)}")
    elif isinstance(data, list):
        for i, item in enumerate(data):
            push_atomic(f"[{i}]: {json.dumps(item, ensure_ascii=False)}")
    else:
        push_atomic(json.dumps(data, ensure_ascii=False, indent=2))
    flush()
    return chunks or [json.dumps(data, ensure_ascii=False)]


def index_json_file(json_path):
    raw_text = json_path.read_text(encoding="utf-8-sig")
    data = json.loads(raw_text)
    chunks = chunk_json_data(data)
    name = json_path.name
    size = json_path.stat().st_size
    pages = len(chunks)
    with closing(docs_conn()) as con:
        prev = con.execute("SELECT display_name, enabled FROM doc_meta WHERE name=?", (name,)).fetchone()
        disp = prev[0] if prev and prev[0] else name
        en = prev[1] if prev and prev[1] is not None else 1
        con.execute("DELETE FROM doc_pages WHERE name=?", (name,))
        con.execute("DELETE FROM doc_meta WHERE name=?", (name,))
        con.executemany(
            "INSERT INTO doc_pages(name,page,text) VALUES(?,?,?)",
            [(name, i, txt) for i, txt in enumerate(chunks, 1)],
        )
        con.execute(
            "INSERT INTO doc_meta(name,pages,size,updated,display_name,enabled,kind) VALUES(?,?,?,?,?,?,?)",
            (name, pages, size, int(time.time() * 1000), disp, en, "json"),
        )
        con.commit()
    _invalidate_json_cache(name)
    return pages


def _compact_entry_for_ai(entry, disp_name):
    """Keep only high-signal semantic metadata; skip raw XDF geometry already in get_table()."""
    if not isinstance(entry, dict):
        return None
    out = {"doc": disp_name}
    for key in (
        "category",
        "purpose",
        "normalized_description",
        "description",
        "summary",
        "xdf_description",
        "confidence",
        "basis",
        "limitations",
        "warnings",
        "notes",
        "search_domain",
    ):
        val = entry.get(key)
        if val not in (None, "", [], {}):
            out[key] = val
    return out if len(out) > 1 else None


def _load_json_doc_index(doc_meta):
    name = doc_meta["name"]
    updated = doc_meta.get("updated")
    disp = doc_meta.get("display_name") or name
    cache_key = (name, updated, disp)
    with _JSON_CACHE_LOCK:
        cached = _JSON_CACHE.get(cache_key)
    if cached is not None:
        return cached
    target = DOCS_DIR / name
    if not target.is_file():
        return {"by_id": {}, "by_title": {}, "overview": {}}
    try:
        data = json.loads(target.read_text(encoding="utf-8-sig"))
    except Exception:
        return {"by_id": {}, "by_title": {}, "overview": {}}
    by_id = {}
    by_title = {}
    if isinstance(data, dict):
        for list_key in _DEF_LIST_KEYS:
            items = data.get(list_key)
            if not isinstance(items, list):
                continue
            for item in items:
                compact = _compact_entry_for_ai(item, disp)
                if not compact:
                    continue
                uid = str(item.get("unique_id") or item.get("id") or "").strip().lower()
                if uid and uid not in by_id:
                    by_id[uid] = compact
                title = str(item.get("title") or item.get("name") or item.get("short_name") or "").strip()
                if title:
                    t_low = title.lower()
                    by_title.setdefault(t_low, compact)
                    short = title.split()[0].lower()
                    if short and len(short) >= 2:
                        by_title.setdefault(short, compact)
        overview = {k: data[k] for k in _OVERVIEW_KEYS if data.get(k)}
    else:
        overview = {}
    parsed = {"by_id": by_id, "by_title": by_title, "overview": overview}
    with _JSON_CACHE_LOCK:
        _JSON_CACHE[cache_key] = parsed
    return parsed


def get_table_doc_context(table_id, title=""):
    """Return compact semantic documentation for a table from enabled JSON docs, if present."""
    enabled_json = [d for d in list_docs() if d["enabled"] and d["kind"] == "json"]
    if not enabled_json:
        return None
    tid = str(table_id or "").strip().lower()
    t_full = str(title or "").strip().lower()
    t_short = title.split()[0].lower() if str(title or "").strip() else ""
    for d in enabled_json:
        idx = _load_json_doc_index(d)
        hit = (tid and idx["by_id"].get(tid)) or (t_full and idx["by_title"].get(t_full)) or (t_short and idx["by_title"].get(t_short))
        if hit:
            return hit
    return None


def get_json_overview_context(max_chars=8000):
    """Build a compact global index/findings block from enabled JSON docs for the system prompt."""
    enabled_json = [d for d in list_docs() if d["enabled"] and d["kind"] == "json"]
    if not enabled_json:
        return ""
    blocks = []
    used = 0
    for d in enabled_json:
        idx = _load_json_doc_index(d)
        ov = idx.get("overview")
        if not ov:
            continue
        chunk = f"[{d['display_name']}]\n" + json.dumps(ov, ensure_ascii=False, separators=(",", ":"))
        if used + len(chunk) > max_chars:
            rem = max_chars - used
            if rem > 200:
                blocks.append(chunk[:rem] + "...")
            break
        blocks.append(chunk)
        used += len(chunk) + 1
    return "\n".join(blocks)


def _fts_query(con, sql, toks, allowed, limit):
    expr_and = " AND ".join(f'"{t}"' for t in toks[:8])
    rows = con.execute(sql, (expr_and, *allowed, int(limit))).fetchall()
    if not rows:
        expr_prefix = " AND ".join(f'"{t}"*' for t in toks[:8])
        rows = con.execute(sql, (expr_prefix, *allowed, int(limit))).fetchall()
    if not rows and len(toks) > 1:
        expr_or = " OR ".join(f'"{t}"' for t in toks[:8])
        rows = con.execute(sql, (expr_or, *allowed, int(limit))).fetchall()
    return rows


def search_docs_fts(query, limit=8, doc=None, kind=None):
    toks = re.findall(r"\w+", str(query or ""))
    if not toks:
        return []
    enabled = [d for d in list_docs() if d["enabled"]]
    if kind in ("pdf", "json"):
        enabled = [d for d in enabled if d["kind"] == kind]
    if doc:
        q = str(doc).strip().lower()
        enabled = [d for d in enabled if d["name"].lower() == q or d["display_name"].lower() == q]
    if not enabled:
        return []
    allowed = [d["name"] for d in enabled]
    disp_map = {d["name"]: d["display_name"] for d in enabled}
    kind_map = {d["name"]: d["kind"] for d in enabled}
    limit = max(1, int(limit))
    sql_one = (
        "SELECT name, page, snippet(doc_pages, 2, '[', ']', '...', 40), bm25(doc_pages) "
        "FROM doc_pages WHERE doc_pages MATCH ? AND name IN ({ph}) "
        "ORDER BY rank LIMIT ?"
    )
    with closing(docs_conn()) as con:
        if len(enabled) > 1 and not doc and not kind:
            json_docs = [d["name"] for d in enabled if d["kind"] == "json"]
            pdf_docs = [d["name"] for d in enabled if d["kind"] == "pdf"]
            if json_docs and pdf_docs:
                # Guarantee JSON matches aren't drowned out by huge PDFs (e.g. Funktionsrahmen).
                j_rows = _fts_query(con, sql_one.format(ph=",".join("?" for _ in json_docs)), toks, json_docs, limit)
                p_rows = _fts_query(con, sql_one.format(ph=",".join("?" for _ in pdf_docs)), toks, pdf_docs, limit)
                j_keep = min(len(j_rows), max(1, limit // 2))
                p_keep = min(len(p_rows), limit - j_keep)
                picked = j_rows[:j_keep] + p_rows[:p_keep]
                seen = {(r[0], r[1]) for r in picked}
                rest = sorted(
                    [r for r in j_rows[j_keep:] + p_rows[p_keep:] if (r[0], r[1]) not in seen],
                    key=lambda r: r[3],
                )
                rows = (picked + rest)[:limit]
            else:
                rows = _fts_query(con, sql_one.format(ph=",".join("?" for _ in allowed)), toks, allowed, limit)
        else:
            rows = _fts_query(con, sql_one.format(ph=",".join("?" for _ in allowed)), toks, allowed, limit)
    return [
        {
            "doc": r[0],
            "display_name": disp_map.get(r[0], r[0]),
            "kind": kind_map.get(r[0], "pdf"),
            "page": r[1],
            "snippet": r[2],
        }
        for r in rows
    ]


def get_doc_page_text(doc, page):
    enabled = [d for d in list_docs() if d["enabled"]]
    q = str(doc or "").strip()
    target = next((d["name"] for d in enabled if d["name"] == q or d["display_name"] == q), None)
    if not target:
        return {"error": f"document '{q}' is not enabled or not found"}
    with closing(docs_conn()) as con:
        row = con.execute(
            "SELECT text FROM doc_pages WHERE name=? AND page=?", (target, int(page))
        ).fetchone()
    if not row:
        return {"error": f"page {page} not found in {target}"}
    txt = row[0]
    cap = 10000
    return {"doc": target, "page": int(page), "text": txt[:cap], "truncated": len(txt) > cap}


def save_and_index_doc(raw_bytes, raw_name):
    low = str(raw_name).lower()
    if low.endswith(".json"):
        kind = "json"
        name = safe_doc_name(raw_name, ".json")
    elif low.endswith(".pdf"):
        kind = "pdf"
        name = safe_doc_name(raw_name, ".pdf")
    else:
        raise ValueError("Unsupported documentation file type. Upload a .pdf or .json file.")
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    target = DOCS_DIR / name
    target.write_bytes(raw_bytes)
    try:
        pages = index_json_file(target) if kind == "json" else index_pdf_file(target)
    except Exception as e:
        if target.is_file():
            try:
                target.unlink()
            except Exception:
                pass
        raise ValueError(f"Failed to index {kind.upper()}: {e}")
    return {"ok": True, "name": name, "kind": kind, "pages": pages, "docs": list_docs()}


def set_doc_enabled(raw_name, enabled):
    name = Path(str(raw_name or "")).name
    en = 1 if enabled else 0
    with closing(docs_conn()) as con:
        con.execute("UPDATE doc_meta SET enabled=? WHERE name=?", (en, name))
        con.commit()
    _invalidate_json_cache(name)
    return list_docs()


def rename_doc(raw_name, display_name):
    name = Path(str(raw_name or "")).name
    disp = str(display_name or "").strip()[:80] or name
    with closing(docs_conn()) as con:
        con.execute("UPDATE doc_meta SET display_name=? WHERE name=?", (disp, name))
        con.commit()
    _invalidate_json_cache(name)
    return list_docs()


def delete_doc(raw_name):
    name = Path(str(raw_name or "")).name
    with closing(docs_conn()) as con:
        con.execute("DELETE FROM doc_pages WHERE name=?", (name,))
        con.execute("DELETE FROM doc_meta WHERE name=?", (name,))
        con.commit()
    _invalidate_json_cache(name)
    target = DOCS_DIR / name
    if target.is_file():
        try:
            target.unlink()
        except Exception:
            pass
    return list_docs()

