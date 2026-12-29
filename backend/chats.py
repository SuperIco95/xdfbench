"""Persistent AI chat history storage (sessions/chats.json)."""
import json
import time

from backend.paths import CHATS_FILE, SESS


def read_chats():
    try:
        data = json.loads(CHATS_FILE.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return sorted(data, key=lambda c: c.get("updated", 0), reverse=True)
    except (FileNotFoundError, ValueError):
        pass
    return []


def write_chats(items):
    SESS.mkdir(parents=True, exist_ok=True)
    CHATS_FILE.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")


def save_chat_entry(p):
    cid = str(p.get("id", "")).strip()
    if not cid:
        raise ValueError("Missing chat id")
    items = [c for c in read_chats() if c.get("id") != cid]
    items.insert(0, {
        "id": cid,
        "title": str(p.get("title", "Chat")).strip()[:80] or "Chat",
        "updated": int(p.get("updated") or time.time() * 1000),
        "bin": str(p.get("bin", "")),
        "car": str(p.get("car", "")),
        "messages": p.get("messages") if isinstance(p.get("messages"), list) else [],
    })
    write_chats(items)
    return read_chats()


def delete_chat_entry(cid):
    cid = str(cid or "").strip()
    items = [c for c in read_chats() if c.get("id") != cid]
    write_chats(items)
    return items

