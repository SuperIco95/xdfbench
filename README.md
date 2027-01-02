# XDF Bench

> **WARNING:** Use this software **entirely at your own risk**. The author takes **no responsibility for damaged or broken engines, ECUs, or vehicles**, or any other damage resulting from its use. You **must** have a properly defined and verified `.xdf` file that exactly matches your `.bin` file, and you **must** verify and correct checksums with an appropriate external tool before flashing.

A lightweight local web app for viewing, comparing, editing, and AI-assisted reviewing of ECU calibration `.bin` files defined by TunerPro `.xdf` files.

Built with **FastAPI** and a modular **vanilla HTML/CSS/JS** frontend — no build step required.

**This software is open source, ad-free and FREE for anyone!**

If someone uses it in a YouTube video, please let me know, or share the video in the Discussion page here :) I would like to see what you're up to and how did the software perform.

[![Buy Me a Coffee](https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20coffee&emoji=&slug=xdfbench&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff)](https://www.buymeacoffee.com/xdfbench)

---

## Requirements

- Python 3.11+
- Dependencies (installed automatically on first run): `fastapi`, `uvicorn`, `pypdf`, `openpyxl`

---

## Installation & Running

### Windows
Double-click `run.bat` or run:
```bat
run.bat
```

### Linux / macOS
```sh
chmod +x run.sh
./run.sh
```

Both scripts create `.venv/`, install `requirements.txt`, start the interactive launcher (`server.py`) at **`http://127.0.0.1:8765`**, and open it in your browser on first start.

In the terminal you can type:
- `r` — restart the server
- `o` — open the URL in your browser
- `q` — stop the server

You can also restart from the web UI via **Settings → Restart server**.

### Manual run
```sh
python -m venv .venv
.venv/bin/pip install -r requirements.txt   # Windows: .venv\Scripts\pip install -r requirements.txt
.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

---

## Features

- **XDF Parsing & Safe Codec (`xdf.py`)**
  - Supports `XDFTABLE`, `XDFCONSTANT` (scalars), and `XDFFLAG` definitions.
  - Safe AST-based `MATH` equation evaluator (no `eval()`). Supports `+`, `-`, `*`, `/`, `%`, `^`, `&`, `|`, `abs`, `sqrt`, `exp`, `log`, `min`, `max`.
  - Nearest-step exhaustive inverse encoding for arbitrary/nonlinear `MATH` equations (rejects out-of-range values).
  - Parses `CATEGORY` and `CATEGORYMEM` metadata and parameter types (`Tables`, `Scalars`, `Flags`).
- **Table & Scalar Editor**
  - Group parameters by **Parameter Category** (folders, collapsed by default), **Parameter Type**, or flat list, with distinct icons for Tables, Scalars, and Flags, plus a mini **copy table name** button next to each item and in the editor header.
  - Search and filter (`Pinned only`, `Changed only`, `Different from file 2 only`), plus **star pinning** on tables (preserved across `.xdf`/`.bin` swaps and manageable by the AI assistant).
  - Cell selection via click, **click-and-drag**, `Shift+click`, and `Shift+Arrow` keys.
  - Inline editing via double-click, `Enter`, or `F2` (formatted to the table's decimal places).
  - Bulk operations (`+`, `-`, `*`, `=`, `+%`, `-%`), **Smooth** (neighbor blending), **Interpolate** (linear 1D / bilinear 2D between endpoints/corners), and **Restore original** on selected cells.
  - **Axis arrows** showing X/Y names and units around maps (with automatic swapped-unit detection and toggle in **Settings**), plus optional **table metadata pills** (size, unit, math, read-only status).
  - Interactive **range slider** + numeric input with `Apply` for editable 1×1 Scalars.
  - Global **Heatmap** toggle (blue → red, theme-aware saturation, preserves amber border on modified cells).
  - **2D / 3D Graph** toggle (closed by default; shown alongside the table with live updates): 2D line chart comparing original vs current for 1D tables and interactive 3D surface plot (full overhead top-down view, X/Y/Z dashed grids and labels, theme-aware heatmap colors matching the 2D table, drag to rotate, scroll to zoom).
  - **Direct graph editing (`Ctrl+drag`)**: hold `Ctrl` to show vertices (selected cells and segments/quads turn blue) and drag up/down to edit one or multiple selected cells together in real time with live table sync across **Edit** and **Side-by-Side** views and hardware min/max clamping.
  - **Floating graph window**: drag by its title bar to detach as an always-on-top window with 8-direction Windows-style edge/corner resizing, **Dock** button to reset position, and **Close** (`✕`) button.
  - **Copy block / Paste** selected cells as TSV (`Ctrl+C` / `Ctrl+V`, layout-independent via `e.code` and `copy`/`paste` events) and **Copy for TunerPro** (full table TSV).
  - **Changes** summary dialog (lists all modified tables & cell counts, quick **Open**, **Restore** table to original, always-available manual **Export report** (`.txt` by default, or `.md` / `.csv` from **Settings**), optional auto-export alongside **Export .bin**, and **Export .bin**).
  - **View report** dialog in the top bar (opens any generated `.txt`, `.md`, or `.csv` Changes report - even without loading a `.bin`/`.xdf` - and displays a clean, collapsible per-table summary with min/max/avg delta stats, color-coded cell changes, and **Copy summary**).
  - **CSV Log Viewer & Map Trace**: open `.csv` datalogs directly in the browser to plot up to 3 channels with stats and overlay visited cell trace badges onto the active table.
  - **Export menu (`.bin` / `.xlsx`)**: export the modified `.bin` (with checksum confirmation) or generate a multi-sheet **Excel (`.xlsx`)** workbook with an `Index` sheet and one worksheet per table (including metadata, axes, ranges, and highlighted modified cells).
  - **Export / Import JSON**: export all loaded tables and values as AI-friendly JSON (`xdf-bench-json`), and selectively diff-import full exports or compact patch JSON files through a preview dialog with SHA-256 / old-value mismatch warnings and per-table checkboxes.
  - **Undo / Redo** (up to 50 steps, `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`).
  - Selection inspector showing coordinates, X/Y axis values, original value/% change, or min/max/avg for multi-cell blocks.
- **File Comparison (File 2)**
  - Load a read-only reference `.bin` (with optional separate `.xdf`), even without loading a main file first.
  - Matches tables by title (handling duplicates in order).
  - Separate tabs for **Edit**, **File 2**, **Side-by-Side** (synchronized 2D compare where you can select/copy TSV or copy selected/all cells **from File 2 into File 1** while File 2 stays strictly read-only), and **Diff (1 - 2)**, with axis-mismatch and size-mismatch warnings.
- **Session Handling**
  - Original source files are never modified working copies live in `sessions/`.
  - Browser refreshes restore your last open table, active tab, expanded folders, and filters **while the server is running**.
  - Restarting the server starts cleanly with no files loaded.
  - Auto-loads as soon as both `.xdf` and `.bin` are picked (with manual **Load** / **Compare** buttons kept as fallback).
- **UI & Customization**
  - **Dark** and **Light** themes (defaults to **Dark**).
  - **Categorized Settings dialog** (`General`, `AI`, `Prompt`, `Reports`, `System`) with theme selector, dismissible **Warning bar** toggle, **Axis arrows** and **Table metadata** toggles, and collapsible visibility checklists for **top navigation buttons** (hidden items move cleanly into an overflow `▾` menu) and **editor toolbar tools**.
  - Resizable left sidebar, collapsible/resizable right AI panel (with an edge button to reopen), and resizable AI message input box.
  - Multi-language support via JSON files in `lang/` (defaults to **English**; includes `en.json` and `bg.json`).
- **AI Calibration Assistant**
  - Works with **OpenAI-compatible** endpoints (LM Studio, Ollama, llama.cpp, OpenAI, OpenRouter, or custom URL) and **native Anthropic** (`/v1/messages`, with prompt caching and dynamic output token limits).
  - Tool calling lets the model search tables (by title, description, or XDF category with multi-word fallback), read tables (including `rows`/`cols`, allowed `[min, max, step]` bounds, and compact embedded `doc` metadata when matching JSON docs are enabled), list modified tables, list diffs against File 2, **pin/unpin tables** (`set_pins` with live sidebar sync), search/read indexed ECU documentation (`search_docs` with optional `doc`/`kind` filters, `get_doc_page`), and propose edits (`propose_changes`).
  - **ECU documentation (PDF & JSON via SQLite FTS5)**: Upload technical reference PDFs and structured JSON knowledge files from the **Docs** drawer tab inside the AI panel. Source files live in `docs/` (gitignored) and are indexed into `sessions/docs.db`:
    - **PDF indexing** automatically normalizes broken diacritics/umlauts, strips repeated header/footer boilerplate on multi-page manuals, and indexes PDF bookmark/outline titles as `[Section: ...]` markers.
    - **JSON indexing** keeps whole JSON objects intact (never splitting records mid-field), supports Unicode FTS5 search, balances results across PDF and JSON docs so huge PDFs never drown out compact JSON references, enriches `get_table()` directly with semantic table descriptions/warnings, and injects compact global overview keys (such as `search_index`, `architecture_summary`, `structural_findings`, `overlaps`, or `glossary`) into the AI system context.
    - Each item appears in one unified list with type badges (**PDF** / **JSON**), an enable/disable checkbox for AI context, rename (`✎`), and remove (`✕`).
  - The AI catalog automatically includes each table's allowed `min..max` range (or `RO:<reason>` for read-only tables) and XDF categories, and the backend strictly rejects out-of-range values or invalid 0-based `row`/`col` indices with explicit error bounds so the model can self-correct.
  - AI **cannot** modify bytes directly - proposed edits appear for manual approval (**Apply all**, **Apply selected**, or **Reject**).
  - Supports streaming responses, collapsible rendered Markdown **Thinking** block with animated spinner and elapsed timer, **Stop** button (`Esc`), tabbed **Chat/Car** & **Docs** drawers with collapsible **All Chats** and **Car Profiles** lists (`localStorage`, inline delete), and attaching `.csv` logs (truncated to 20 KB).
  - **Context mode (`Full` / `Lite`)**: Switch in **Settings → Prompt** between sending the full table catalog (**Full**) or omitting it to save prompt tokens (**Lite** — lets the AI discover tables via `search_tables` with short queries, useful for small local models or large definitions).
  - **Loop & truncation protection**: Deduplicates repeated tool calls, stops after repeated duplicate loops, and warns cleanly when a model hits its output/context limit mid-tool-call.
  - **Persistent chat history**: Conversations (including context, Thinking blocks with durations, and auto-generated titles) are saved to `sessions/chats.json` across browser refreshes and server restarts.
  - Editable **System Prompt** stored in `system_prompt.txt` and editable live inside **Settings → Prompt**.

---

## Usage

1. **Load files**: Choose your `.xdf` and `.bin` in the top bar (loads automatically once both are selected, or click **Load**). Once loaded, click the `.bin` filename pill (`▾`) to swap in another `.bin` (keeping the current `.xdf`) or another `.xdf` (keeping the current `.bin` and its edits).
2. **Browse & edit**:
   - Use the left sidebar to search, filter, or switch between **Parameter Category**, **Parameter Type**, and flat list.
   - Drag-select or `Shift`-select cells, use `+`, `-`, `*`, `=` with a value in the toolbar, or double-click a cell to edit inline.
   - For Scalars, drag the slider or type a value and press **Enter** / **Apply**.
   - Use **Heatmap** in the top bar to color-code values across all tables.
3. **Compare with File 2**: Click **Compare with file 2**, pick a `.bin` (and optional `.xdf`). You can load File 2 even before loading a main file.
4. **Export**: Click **Export .bin** and confirm the checksum warning dialog to download `<name>_modified.bin`.
5. **AI Assistant**: Open **Settings** (gear icon) to pick a provider, Base URL, API key (optional for local), model, temperature, language, and system prompt. Click **Test connection** to fetch available models.

---

## Adding a New Language

1. Copy `lang/en.json` to `lang/<code>.json` (e.g., `lang/de.json`).
2. Change `"_name"` to the display name (e.g., `"Deutsch"`).
3. Translate the string values (keep `{placeholders}` intact).
4. Refresh the app - the new language is detected automatically in **Settings → Language**.

---

## Customizing the AI System Prompt

Edit `system_prompt.txt` directly or inside **Settings → System prompt (system_prompt.txt)**. Changes apply on the next message without restarting the server. Use **Reset default** in Settings to restore the built-in prompt.

### AI Endpoints
- **LM Studio**: `http://127.0.0.1:1234/v1`
- **Ollama**: `http://127.0.0.1:11434/v1`
- **llama.cpp**: `http://127.0.0.1:8080/v1`
- **OpenAI**: `https://api.openai.com/v1`
- **Anthropic**: `https://api.anthropic.com/v1` (native `/v1/messages`)
- **OpenRouter**: `https://openrouter.ai/api/v1`

---

## Safety & Validation

- **Validate first**: Before relying on edits, compare 5–10 tables against TunerPro (axes, signed/16-bit values, nonlinear `MATH`). Change one cell, export, and confirm in TunerPro that only that value changed.
- **Checksums are NOT verified or corrected**: Always fix checksums with an appropriate external tool before flashing to an ECU.
- **Data privacy**: When using a cloud AI provider, table data, your car profile, and any attached CSV log are sent to that provider.
- API keys are stored in browser `localStorage` in plain text only if you check **Remember key on this computer**.

---

## Known Limitations

- Read-only types: floating point, bit flags, bitmasks, custom strides, data over 16 bits, and `MATH` referencing other variables.
- Axes cannot be edited.
- **Copy for TunerPro** copies table values only (no axis labels).
- Undo/Redo history is kept in memory (up to 50 steps) and resets on server restart.

---

## Roadmap

- Support for **MegaSquirt** is planned in the future.
- A2L compatibility
- WinOLS CSV Map Export compatibility
- ME7.x Checksum correction during export
- Requested features from you?

---



```text
server.py           # Interactive launcher (banner, r/o/q commands, auto-restart)
app.py              # FastAPI entry point wiring API routes, static assets & AI chat stream
xdf.py              # XDF XML parser, category/type mapping, safe MATH evaluator & codec
backend/            # Backend modules (paths, state, chats, docs FTS5/enrichment, ai, excel_export, json_io)
index.html          # Frontend HTML shell & dialogs
css/                # Modular stylesheets (base, layout, editor, chat, graph, dialogs, settings, logs)
js/                 # Modular vanilla JS (core, i18n, sidebar, editor, compare, graph, export, json_io, ...)
lang/               # Auto-discovered UI translation JSON files (en.json, bg.json)
CHANGELOG.md        # Project changelog
system_prompt.txt   # Editable base system prompt for the AI assistant
requirements.txt    # Python dependencies (fastapi, uvicorn, pypdf, openpyxl)
run.bat / run.sh    # Launch scripts for Windows and Linux/macOS
docs/               # Uploaded ECU PDF & JSON documentation (gitignored)
sessions/           # Runtime working copies, chats.json, docs.db (gitignored)
```
## Screenshots
<img width="1919" height="1079" alt="Screenshot_12" src="https://github.com/user-attachments/assets/bd29875a-d601-4b2d-867d-1a2a753dfd21" />
