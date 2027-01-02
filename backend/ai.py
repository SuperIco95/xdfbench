"""AI provider clients (OpenAI-compatible & native Anthropic SSE), tool schemas, and job cancellation."""
import json
import socket
import threading
import urllib.error
import urllib.request


def _fn(name, desc, props, required=None):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": desc,
            "parameters": {
                "type": "object",
                "properties": props,
                "required": list(props) if required is None else required,
            },
        },
    }


_STR = {"type": "string"}
_CELL = {
    "type": "object",
    "properties": {"row": {"type": "integer"}, "col": {"type": "integer"}, "value": {"type": "number"}},
    "required": ["row", "col", "value"],
}
_CHANGE = {
    "type": "object",
    "properties": {"table_id": _STR, "reason": _STR, "cells": {"type": "array", "items": _CELL}},
    "required": ["table_id", "cells", "reason"],
}

TOOLS = [
    _fn("search_tables", "Search tables by title, description, or XDF category", {"query": _STR}),
    _fn("get_table", "Get one table with axes, allowed [min, max, step] range, and original/current values", {"table_id": _STR}),
    _fn("get_changed_tables", "List modified tables", {}),
    _fn("get_differences", "List tables that differ between the loaded file (file 1) and the comparison file (file 2)", {}),
    _fn(
        "set_pins",
        "Add or remove pins for tables in the user's sidebar list. Accepts table ids, titles, or short names. "
        "Use when the user asks to pin/unpin maps or when curating the active set of maps for the task.",
        {
            "pin": {"type": "array", "items": _STR},
            "unpin": {"type": "array", "items": _STR},
        },
        required=[],
    ),
    _fn(
        "search_docs",
        "Search indexed ECU documentation (PDF & JSON) by keyword or table/function name (e.g. LDRXN, KFMIRL). "
        "Returns matching document, type, page/chunk number, and snippet. Optional doc/kind filters narrow results.",
        {
            "query": _STR,
            "doc": _STR,
            "kind": {"type": "string", "enum": ["pdf", "json"]},
        },
        required=["query"],
    ),
    _fn(
        "get_doc_page",
        "Read the full text of a specific page/chunk from an indexed ECU PDF or JSON document.",
        {"doc": _STR, "page": {"type": "integer"}},
    ),
    _fn(
        "propose_changes",
        "Propose edits for user approval. Rows/cols are 0-based; value is in engineering units and MUST stay "
        "within the table's allowed [min, max] range (read-only tables cannot be edited).",
        {"changes": {"type": "array", "items": _CHANGE}, "notes": _STR},
    ),
]

JOBS = {}  # running chat requests, so Stop can cut the model connection at once
JOBS_LOCK = threading.Lock()


def register_job(rid):
    job = {"stop": False, "r": None}
    with JOBS_LOCK:
        JOBS[rid] = job
    return job


def pop_job(rid):
    with JOBS_LOCK:
        return JOBS.pop(rid, None)


def is_anthropic(cfg):
    return cfg.get("provider") == "anthropic" or "api.anthropic.com" in str(cfg.get("url", "")).lower()


def ai_open(cfg, path, body=None):
    url = cfg["url"].strip().rstrip("/") + path
    if not url.startswith(("http://", "https://")):
        raise ValueError("Invalid AI base URL")
    headers = {"Content-Type": "application/json"}
    key = (cfg.get("key") or "").strip()
    if key:
        if is_anthropic(cfg):
            headers["x-api-key"] = key
            headers["anthropic-version"] = "2023-06-01"
        else:
            headers["Authorization"] = "Bearer " + key
    elif is_anthropic(cfg):
        headers["anthropic-version"] = "2023-06-01"
    try:
        req = urllib.request.Request(url, json.dumps(body).encode() if body else None, headers)
        return urllib.request.urlopen(req, timeout=600 if body else 15)
    except urllib.error.HTTPError as e:
        raise ValueError(f"AI server returned {e.code}: {e.read().decode(errors='replace')[:500]}")
    except urllib.error.URLError as e:
        raise ValueError(f"Cannot connect to {url}: {e.reason}")


def ai_complete_once(cfg, messages, max_tokens=48):
    if is_anthropic(cfg):
        sys_txt = "\n\n".join(str(m["content"]) for m in messages if m.get("role") == "system" and m.get("content"))
        msgs = [{"role": m["role"], "content": str(m.get("content", ""))} for m in messages if m.get("role") != "system"]
        payload = {"model": cfg["model"], "max_tokens": max_tokens, "messages": msgs, "stream": False}
        if sys_txt:
            payload["system"] = sys_txt
        with ai_open(cfg, "/messages", payload) as r:
            j = json.load(r)
        parts = [b.get("text", "") for b in j.get("content") or [] if b.get("type") == "text"]
        return "".join(parts).strip()
    payload = {"model": cfg["model"], "messages": messages, "max_tokens": max_tokens, "stream": False}
    with ai_open(cfg, "/chat/completions", payload) as r:
        j = json.load(r)
    return str(j["choices"][0]["message"].get("content") or "").strip()


_LIMIT_CACHE = {}  # (url, model) -> (ts, limit_or_None)


def fetch_model_limit(cfg):
    """Best-effort dynamic context limit lookup (LM Studio /api/v0/models, OpenRouter/vLLM /models)."""
    import time
    base = str(cfg.get("url") or "").strip().rstrip("/")
    model = str(cfg.get("model") or "").strip()
    if not base or not model:
        return None
    key = (base, model)
    now = time.time()
    cached = _LIMIT_CACHE.get(key)
    if cached and now - cached[0] < 15:
        return cached[1]
    limit = None
    if cfg.get("provider") == "lm" or (base.endswith("/v1") and ("127.0.0.1" in base or "localhost" in base)):
        root = base[:-3] if base.endswith("/v1") else base
        try:
            req = urllib.request.Request(root + "/api/v0/models", headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=2) as r:
                for m in json.load(r).get("data") or []:
                    if m.get("id") == model:
                        lim = m.get("loaded_context_length") or m.get("max_context_length")
                        if lim:
                            limit = int(lim)
                        break
        except Exception:
            pass
    if limit is None and is_anthropic(cfg):
        ml = model.lower()
        if any(k in ml for k in ("opus-5", "sonnet-5", "claude-5", "opus-4-6", "sonnet-4-6")):
            limit = 1_000_000
        else:
            limit = 200_000
    if limit is None and not is_anthropic(cfg):
        try:
            with ai_open(cfg, "/models") as r:
                for m in json.load(r).get("data") or []:
                    if m.get("id") == model:
                        lim = (
                            m.get("loaded_context_length")
                            or m.get("context_length")
                            or m.get("max_model_len")
                            or m.get("max_context_length")
                            or (m.get("top_provider") or {}).get("context_length")
                        )
                        if lim:
                            limit = int(lim)
                        break
        except Exception:
            pass
    _LIMIT_CACHE[key] = (now, limit)
    return limit


def cut_connection(r):
    try:
        r.fp.raw._sock.shutdown(socket.SHUT_RDWR)
    except Exception:
        pass


def stop_job(rid):
    with JOBS_LOCK:
        job = JOBS.get(rid)
        if not job:
            return
        job["stop"] = True
        conn = job["r"]
    if conn:
        cut_connection(conn)


def _anthropic_max_tokens(model):
    """Choose a safe output token limit for Claude models so large tool calls & thinking aren't truncated."""
    m = str(model or "").lower()
    if any(k in m for k in ("opus-5", "sonnet-5", "claude-5")):
        return 65536
    if any(k in m for k in ("opus-4", "sonnet-4", "claude-4", "3-7", "3.7")):
        return 32768
    if "claude-3-5" in m or "3.5" in m:
        return 8192
    return 32768


def to_anthropic_payload(body):
    sys_parts = []
    out = []
    for m in body["messages"]:
        role = m.get("role")
        if role == "system":
            if m.get("content"):
                sys_parts.append(str(m["content"]))
        elif role == "tool":
            block = {"type": "tool_result", "tool_use_id": m["tool_call_id"], "content": str(m.get("content", ""))}
            if out and out[-1]["role"] == "user" and isinstance(out[-1]["content"], list):
                out[-1]["content"].append(block)
            else:
                out.append({"role": "user", "content": [block]})
        elif role == "assistant":
            blocks = []
            if m.get("content"):
                blocks.append({"type": "text", "text": str(m["content"])})
            for tc in m.get("tool_calls") or []:
                f = tc.get("function") or {}
                try:
                    inp = json.loads(f.get("arguments") or "{}")
                except Exception:
                    inp = {}
                blocks.append({"type": "tool_use", "id": tc["id"], "name": f.get("name", ""), "input": inp})
            if blocks:
                out.append({"role": "assistant", "content": blocks})
        else:
            out.append({"role": "user", "content": str(m.get("content", ""))})
    tools = [
        {"name": t["function"]["name"], "description": t["function"]["description"], "input_schema": t["function"]["parameters"]}
        for t in body.get("tools") or []
    ]
    if tools:
        tools[-1]["cache_control"] = {"type": "ephemeral"}
    req = {
        "model": body["model"],
        "max_tokens": _anthropic_max_tokens(body.get("model")),
        "messages": out,
        "stream": True,
    }
    if sys_parts:
        req["system"] = [{"type": "text", "text": "\n\n".join(sys_parts), "cache_control": {"type": "ephemeral"}}]
    if tools:
        req["tools"] = tools
    if "temperature" in body:
        req["temperature"] = body["temperature"]
    return req


def anthropic_stream(cfg, body, job):
    """Native Anthropic /v1/messages SSE stream, normalized to OpenAI message/tool_calls format."""
    text = ""
    calls = {}
    blocks = {}
    done = False
    stop_reason = None
    in_tok = 0
    out_tok = 0
    payload = to_anthropic_payload(body)
    try:
        conn_ctx = ai_open(cfg, "/messages", payload)
    except ValueError as e:
        if "temperature" in payload and "temperature" in str(e).lower() and "400" in str(e):
            payload.pop("temperature", None)
            conn_ctx = ai_open(cfg, "/messages", payload)
        else:
            raise
    with conn_ctx as r:
        job["r"] = r
        if job["stop"]:
            return
        for line in r:
            line = line.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if not data:
                continue
            j = json.loads(data)
            et = j.get("type")
            if et == "error":
                err = j.get("error") or {}
                raise ValueError(f"AI error: {err.get('message') or err}")
            elif et == "message_start":
                u = (j.get("message") or {}).get("usage") or {}
                if u.get("input_tokens"):
                    in_tok = int(u["input_tokens"])
            elif et == "message_delta":
                d = j.get("delta") or {}
                if d.get("stop_reason"):
                    stop_reason = d["stop_reason"]
                u = j.get("usage") or {}
                if u.get("output_tokens"):
                    out_tok = int(u["output_tokens"])
                if in_tok or out_tok:
                    yield "usage", {"used": in_tok + out_tok, "exact": True}
            elif et == "content_block_start":
                idx = j.get("index", 0)
                cb = j.get("content_block") or {}
                blocks[idx] = cb
                if cb.get("type") == "tool_use":
                    calls[idx] = {
                        "id": cb.get("id") or f"call{idx}",
                        "type": "function",
                        "function": {"name": cb.get("name", ""), "arguments": ""},
                    }
            elif et == "content_block_delta":
                idx = j.get("index", 0)
                d = j.get("delta") or {}
                dt = d.get("type")
                if dt == "text_delta" and d.get("text"):
                    text += d["text"]
                    yield "text", d["text"]
                elif dt == "thinking_delta" and d.get("thinking"):
                    yield "think", d["thinking"]
                elif dt == "input_json_delta" and idx in calls:
                    calls[idx]["function"]["arguments"] += d.get("partial_json", "")
            elif et == "message_stop":
                done = True
                break
    if job["stop"]:
        return
    if not done:
        raise ValueError("Connection to the model closed before the response finished.")
    m = {"role": "assistant", "content": text}
    if calls:
        m["tool_calls"] = [
            {**calls[k], "function": {**calls[k]["function"], "arguments": calls[k]["function"]["arguments"] or "{}"}}
            for k in sorted(calls)
        ]
    if stop_reason == "max_tokens":
        yield "finish", "length"
    elif stop_reason:
        yield "finish", stop_reason
    yield "message", m


def ai_stream(cfg, body, job):
    """Yields ('think'|'text', delta) while generating, then ('message', assistant message)."""
    if is_anthropic(cfg):
        yield from anthropic_stream(cfg, body, job)
        return
    text = ""
    calls = {}
    done = False
    finish_reason = None
    stream_body = {**body, "stream": True}
    if "stream_options" not in stream_body:
        stream_body["stream_options"] = {"include_usage": True}
    try:
        conn_ctx = ai_open(cfg, "/chat/completions", stream_body)
    except ValueError as e:
        if "stream_options" in str(e) and "400" in str(e):
            conn_ctx = ai_open(cfg, "/chat/completions", {**body, "stream": True})
        else:
            raise
    with conn_ctx as r:
        job["r"] = r
        if job["stop"]:
            return
        if "json" in r.headers.get("Content-Type", ""):  # server ignored stream=True
            rj = json.load(r)
            u = rj.get("usage") or {}
            total = u.get("total_tokens") or (int(u.get("prompt_tokens") or 0) + int(u.get("completion_tokens") or 0))
            if total:
                yield "usage", {"used": int(total), "exact": True}
            ch0 = rj["choices"][0]
            m = ch0["message"]
            if m.get("content"):
                yield "text", m["content"]
            if ch0.get("finish_reason"):
                yield "finish", ch0["finish_reason"]
            yield "message", m
            return
        for line in r:
            line = line.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                done = True
                break
            j = json.loads(data)
            if j.get("error"):
                raise ValueError(f"AI error: {j['error']}")
            u = j.get("usage") or {}
            if u:
                total = u.get("total_tokens") or (int(u.get("prompt_tokens") or 0) + int(u.get("completion_tokens") or 0))
                if total:
                    yield "usage", {"used": int(total), "exact": True}
            if not j.get("choices"):
                continue
            ch = j["choices"][0]
            d = ch.get("delta") or {}
            if ch.get("finish_reason"):
                finish_reason = ch["finish_reason"]
                done = True
            think = d.get("reasoning_content") or d.get("reasoning")
            if think:
                yield "think", think
            if d.get("content"):
                text += d["content"]
                yield "text", d["content"]
            for c in d.get("tool_calls") or []:
                n = c.get("index", 0)
                x = calls.setdefault(n, {"id": f"call{n}", "type": "function", "function": {"name": "", "arguments": ""}})
                if c.get("id"):
                    x["id"] = c["id"]
                f = c.get("function") or {}
                if f.get("name"):
                    x["function"]["name"] = f["name"]
                x["function"]["arguments"] += f.get("arguments") or ""
    if job["stop"]:
        return
    if not done:
        raise ValueError("Connection to the model closed before the response finished.")
    m = {"role": "assistant", "content": text}
    if calls:
        m["tool_calls"] = [calls[k] for k in sorted(calls)]
    if finish_reason:
        yield "finish", finish_reason
    yield "message", m

