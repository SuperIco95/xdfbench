#!/bin/sh
cd "$(dirname "$0")" || exit 1
[ -d .venv ] || python3 -m venv .venv || exit 1
.venv/bin/pip install -q -r requirements.txt || exit 1
(sleep 2; .venv/bin/python -m webbrowser http://127.0.0.1:8765) &
exec .venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
