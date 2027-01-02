# AGENTS.md — XDF Bench Project Context

Local web app for viewing, comparing, editing, and AI-assisted reviewing of ECU `.bin` files using TunerPro `.xdf` definitions.
**Stack:** Python 3.11+ (`fastapi`, `uvicorn`, `pypdf`, `openpyxl`) + modular vanilla HTML/CSS/JS (no build step, no framework).

## Architecture Overview
- `server.py`: Interactive launcher (`run.bat` / `run.sh`). Starts uvicorn on `127.0.0.1:8765`, auto-opens browser once, handles `r`/`o`/`q` terminal commands, and auto-restarts on exit code `75`.
- `xdf.py`: XDF XML parser (`XDFTABLE`, `XDFCONSTANT`/`Scalars`, `XDFFLAG`/`Flags`, `CATEGORY`/`CATEGORYMEM`), safe AST `MATH` evaluator, and exhaustive nearest-step `encode()` (≤ 16-bit, cached in `z._inv`).
- `app.py`: Thin FastAPI entry point wiring `TrustedHostMiddleware` (`127.0.0.1`, `localhost`), middleware (`POST` requires `X-App: 1`), exception handlers, static routes (`/`, `/css/{name}`, `/js/{name}` with path-traversal protection and `Cache-Control: no-store`), and all `/api/*` endpoints to `backend/*`. `/api/load` accepts both `xdf` and `bin`, or only one of them to swap against the current session (preserving pins via `keep_pins=True`). Includes `/api/pins`, `/api/context` (token/limit estimate), `/api/chats/title` (auto-title with `<think>` stripping), and `/api/chat` (shared `_build_system_prompt()` with Full vs Lite `context_mode`, XDF `categories_summary()`, pinned table context, JSON overview injection, category-aware `search_tables` with multi-word fallback, `seen_calls` + `dup_streak` duplicate tool-call guards, `finish_reason == "length"` truncation guard, and single-proposal guard).

### Backend (`backend/`)
- `paths.py`: Shared paths (`HERE`, `SESS`, `LANG`, `PROMPT_FILE`, `CHATS_FILE`, `DOCS_DIR`, `DOCS_DB`), `DEFAULT_PROMPT`, and `read_prompt()`.
- `state.py`: In-memory state `S` (starts clean on server restart), `load()` (`keep_ref`, `keep_pins`), `clear()`, `save()`, `table()` (id/title/short-name lookup), `labels()`, `changed_count()`, `decode()`, `keys()`, `reference()`, `differences()`, `table_range()`, `view()` (includes `x_unit`/`y_unit`/`x_name`/`y_name` and `range`), `listing()`, `set_pins()`, `state_payload()`, `plan()` (0-based bounds + shared-byte conflict checks), `for_ai()`, `categories_summary()`, and `catalog()` (includes allowed `min..max` and optional categories).
  - **Caching invariant:** `S["_keys"]`, `S["_key_by_id"]`, `S["_catalog"]` (and `ref["_keys"]`) are computed lazily per loaded XDF and invalidated in `load()` / `clear()` (making `differences()` O(N) and avoiding repeated `catalog()` rebuilds per AI turn).
- `chats.py`: Persistent AI chat history (`sessions/chats.json`).
- `docs.py`: Uploaded PDF/JSON documentation stored in `docs/` (gitignored) and indexed into SQLite FTS5 (`sessions/docs.db`). `doc_meta` tracks `display_name`, `enabled`, `kind` (`pdf`|`json`); search/read only touch enabled docs.
  - **PDF indexing (`index_pdf_file`)**: normalizes broken LaTeX/Vivace umlauts (`¨a`/`¨o`/`¨u` and combining diaeresis), auto-strips repeated header/footer margin lines across multi-page PDFs, and prepends `[Section: ...]` titles extracted from the PDF outline/bookmarks.
  - **JSON indexing (`chunk_json_data`)**: packs whole records atomically (never slicing JSON objects mid-field) and keeps oversized single records intact; `get_doc_page_text()` allows up to 10,000 chars.
  - **Cached JSON enrichment**: `_load_json_doc_index()` caches `by_id`, `by_title`, and global overview keys (`search_index`, `topics`, `glossary`, `aliases`, `architecture_summary`, `structural_findings`, `overlaps`), invalidated on upload/toggle/rename/delete. `get_table_doc_context()` enriches `state.for_ai()` directly with compact semantic metadata (`doc`), and `get_json_overview_context()` injects the combined compact overview (capped at 8,000 chars) into `/api/chat`.
  - **Unicode & balanced FTS search (`search_docs_fts`)**: uses `\w+` tokenization (supports umlauts/Cyrillic), exact `AND` → prefix `AND` → `OR` fallback, optional `doc`/`kind` filters, and balanced JSON+PDF slot reservation when both are enabled so huge PDFs cannot drown out JSON hits.
- `ai.py`: OpenAI-compatible and native Anthropic (`/v1/messages`, `x-api-key`, `anthropic-version: 2023-06-01`, prompt `cache_control: ephemeral`, dynamic `_anthropic_max_tokens()`, temperature fallback on 400) streaming clients, `fetch_model_limit()` (LM Studio `/api/v0/models`, Anthropic defaults, `/models`), `TOOLS` schema (`search_tables`, `get_table`, `get_changed_tables`, `get_differences`, `set_pins`, `search_docs` with optional `doc`/`kind` filters, `get_doc_page`, `propose_changes`), English error messages, and thread-safe `JOBS` cancellation (`JOBS_LOCK`, `register_job()`, `pop_job()`, `stop_job()`).
- `excel_export.py`: Multi-sheet Excel (`.xlsx`) exporter via `openpyxl` (`build_workbook_bytes()` with an `Index` sheet and one worksheet per table, highlighted modified cells, and sanitized unique sheet names).
- `json_io.py`: AI-friendly JSON export (`build_export_bytes()`, format `xdf-bench-json`) and selective diff-based import (`_extract_requests()`, supporting both full exports and compact patch JSON files).

### Frontend (`index.html`, `css/`, `js/`)
- `index.html`: HTML shell + `<dialog>` markup. Defaults to **English** (`lang/en.json`) and **Dark** theme. Loads ordered `css/*.css` and classic `<script src="/js/...">` (shared global scope).
- `css/`: Split stylesheets loaded in order:
  1. `base.css` — theme tokens (`:root`, light/dark), reset, layout grid, scrollbars, base controls.
  2. `layout.css` — header, overflow nav menu (`.nav-more-*`), file pickers, warning bar, left sidebar tree/folders, pin styles.
  3. `editor.css` — main workspace, toolbar, tabs, axis arrows, inspector, scalar slider box, map table, side-by-side 2D compare (`.sbs-*`, `.ref-map`).
  4. `chat.css` — right AI sidebar, edge reopen button, tabbed drawers (`Chat/Car` & `Docs`), accordion chat/car lists, chat bubbles, thinking, spinner, proposal box, input bar.
  5. `graph.css` — 2D/3D canvas container, floating window, 8-direction resize handles.
  6. `dialogs.css` — `<dialog>` chrome, toast, Changes, Report Viewer, and Donate dialogs.
  7. `settings.css` — categorized Settings dialog (sidebar tabs, toggle cards, collapsible checkbox grids, danger card, mobile layout).
  8. `logs.css` — CSV Log Viewer dialog chart/stats and Map Trace cell overlay badges.
- `js/`: Modular vanilla JS loaded in this exact order:
  1. `core.js` — DOM helpers (`$`, `el`, `toast`), shared state (`S`, `T`, `sel`, `anchor`, `dragging`, `msgs`, `heatmap`, `showAxisArrows`, `showTableMeta`, `showWarnBar`, `TOOLBAR_TOOLS`/`toolbarCfg`/`toolOn()`, `NAV_ITEMS`/`navCfg`/`navOn()`, `activeTab`, `showGraph`, `openFolders`, `reportCfg`), `api()`, `b64()`, `applyTheme()`, `bindFileLabel()`, `ax()`, `tsv()`, `cleanExt()`, `heatColor()`, `ICONS`, `makePinBtn()`, `makeCopyNameBtn()`.
  2. `i18n.js` — `tr()`, `applyI18n()`, `loadLang()`, `initI18n()`, `updateChangesBtn()`.
  3. `sidebar.js` — table list/folders (`makeTableItem()`, `list()`), collapsed by default, preserves folder state on `onlyDiff`, supports **Pinned only** filter (`#onlypinned`) and star pin buttons.
  4. `editor.js` — table rendering, optional metadata pills (`showTableMeta`), axis arrows (`wrapWithAxisArrows()` with swapped-unit guard), inspector, inline edit (`T.dp`), rectangular/Shift selection, Scalar slider, bulk math, Smooth, **Interpolate** (`interpolateSelection()`), Copy/Paste (`Ctrl+C`/`Ctrl+V`), Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), configurable toolbar buttons (`toolOn()`). Uses `tr('cell_tooltip', ...)`; avoid shadowing global helpers (`tr`, `el`, `ax`) with local variables (use `trEl` for rows).
  5. `compare.js` — side-by-side 2D comparison view (`activeTab === 'side'`) and read-only File 2 table (`refSel`, `refAnchor`, `lastActiveGrid`, `buildRefTable()`, `buildRefActions()`, `buildSideBySide()`, `copyRefToFile1()`). Supports selecting/copying TSV or copying selected/all cells **from File 2 into File 1** while keeping File 2 strictly read-only.
  6. `graph.js` — 2D/3D Canvas graph (`ctrlHeld`, `setCtrlHeld()`, `placeInspector()`, `renderGraph()`), closed by default (`showGraph` is `false` unless `localStorage.showgraph === '1'`), floating window (`localStorage.graphpos`) with 8-direction resize/Dock/Close. Holding `Ctrl` on editable maps lights up all vertices; selected cells (and quads/segments between adjacent selected cells) turn **blue**, and `Ctrl+drag` on any blue dot or inside the blue selection moves all selected cells together with live table sync (`edit` and `side` views) and hardware `[min, max]` clamping. Releasing `Ctrl` hides unselected dots.
  7. `changes.js` — Changes summary dialog & report export (`txt`/`md`/`csv`, optional auto-export via `localStorage.reportcfg`).
  8. `reports.js` — Report Viewer parser/summary for `.txt`, `.md`, `.csv`.
  9. `logs.js` — client-side CSV Log Viewer (chart + stats) and Map Trace overlay (`logData`, `logFileRef`, `logTraceOn`, `computeMapTrace()`, `applyTraceToTable()`).
  10. `settings.js` — categorized 5-tab Settings modal (`general`, `ai`, `prompt`, `reports`, `system`; `localStorage.settingsTab`) with interface/theme/warning bar toggles, collapsible `NAV_ITEMS` and `TOOLBAR_TOOLS` visibility checklists, `axis_arrows` / `table_meta` toggles, **Full/Lite** `#ctx_mode` selector, model tester (`#model_sel` + `#model`), prompt editor, language picker, report export prefs, and **Restart server** button (`POST /api/restart` + poll).
  11. `cars.js` — vehicle profile CRUD & collapsible `#car_list` selector with inline delete.
  12. `docs.js` — PDF/JSON doc upload/toggle/rename/delete UI inside `#docs_menu_panel`.
  13. `chat.js` — Markdown renderer (`md()`), tabbed drawer toggles (`Chat/Car` & `Docs`), collapsible `#chat_list` with inline delete, chat persistence/auto-title, `formatDuration()` thinking timer, live `pins` sync from AI `set_pins` tool, `turn_msgs` history retention, context estimator helper (`refreshCtxEstimate()`), AI proposal box, streaming send/stop.
  14. `layout.js` — header/sidebar toggles (`applyWarnBar()`, `applyNavBar()`, overflow `#nav_more_menu`, `#chat_edge`), auto-load (`e && e.isTrusted`), resizable sidebars (`navw`, `chatw`, `msgh`), `refresh()`, main actions.
  15. `export.js` — Export dropdown menu (`.bin` with checksum confirm & `.xlsx` via `export/excel`).
  16. `json_io.js` — JSON export and selective diff-based import dialog (`#jsonimpdlg`) with SHA-256 / old-value mismatch warnings and per-table checkboxes.
  17. `init.js` — startup bootstrap & `localStorage.uistate` restore (keyed by `name:sha256`, including `onlyPinned`).

## Conventions for New Features
- Put substantially different new features in their **own dedicated module file** (`js/<feature>.js`, `backend/<feature>.py`, and `css/<feature>.css` when sizable) rather than growing existing modules.
- Wire new JS/CSS files in `index.html` in dependency order (served automatically by `/js/{name}` and `/css/{name}`).
- Never shadow global JS helpers (`tr`, `el`, `ax`, `api`, `toast`, `tsv`, `md`).
- Keep `lang/en.json` and `lang/bg.json` key sets strictly identical, and keep File 2 strictly read-only.

### Localization & Prompt
- `lang/en.json`, `lang/bg.json`: Keep key sets strictly identical when adding/renaming UI strings.
- `system_prompt.txt`: Base AI prompt read dynamically on every `/api/chat` request (covers PDF & JSON documentation, checking `search_index`/overview for casual requests, short 1–2 word tool queries, and using `get_table()`'s embedded `doc` metadata).

## Verification Commands (PowerShell)
- JS syntax: `Get-ChildItem js\*.js | ForEach-Object { node --check $_.FullName }`
- Python syntax: `.venv\Scripts\python.exe -m py_compile app.py xdf.py server.py backend\*.py`
- Lang key parity: compare JSON keys of `lang/en.json` and `lang/bg.json` via `.venv\Scripts\python.exe`.
