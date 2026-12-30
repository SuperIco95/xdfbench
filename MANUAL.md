# XDF Bench — User Manual

> **Important:** Use this software entirely at your own risk. The author takes no responsibility for damaged engines, ECUs, or vehicles. Always use a verified `.xdf` file that matches your `.bin` file, and **always verify and fix checksums with an external tool before flashing** to a vehicle.

---

## What is XDF Bench?

**XDF Bench** is a local desktop web app that lets you:
- **view and edit** maps and parameters in ECU `.bin` files using `.xdf` definitions (the same format used by TunerPro);
- **compare** two files side by side and see exactly which cells differ;
- **visualize** maps as interactive 2D/3D graphs and edit values directly with your mouse;
- **review files with an AI assistant** (local or cloud) that can inspect tables, logs, and your uploaded documentation — and **propose** changes that you approve manually.

Everything runs **locally on your computer** - just run local Ai model (LM Studio is natively supported) of your choice and connect it from the settings. This app has no ads, no subscriptions, and no internet connection required unless you choose a cloud AI provider.

---

## Getting Started

- **Windows:** double-click `run.bat`
- **Linux / macOS:** run `./run.sh`

On first launch, the script automatically sets up the environment, installs dependencies, starts the local server at **`http://127.0.0.1:8765`**, and opens it in your browser.

In the terminal window, you can type:
- **`r`** — restart the server;
- **`o`** — reopen the app in your browser;
- **`q`** — stop the server.

You can also restart directly from the web interface via **⚙ Settings → Restart server**.

---

## Layout Overview

The interface has 4 main areas:
1. **Top bar** — file pickers, comparison, Heatmap, Undo/Redo, Changes, View report, Export `.bin`, Donate, Settings, AI panel toggle, and Light/Dark theme toggle.
2. **Left sidebar** — parameter list, search bar, grouping options, and filters.
3. **Center workspace** — the table/scalar editor, file comparison views, and 2D/3D graph.
4. **Right sidebar (AI)** — chat panel plus collapsible controls for saved chats, car profiles, CSV logs, and documentation.

*You can resize the left and right sidebars — and the height of the AI message box — by dragging their borders.*

---

## Features Guide

### 1. Loading Files & Protecting Your Originals
- Pick your files using **Choose .xdf** and **Choose .bin** in the top left.
- Once both are selected, they **load automatically** (there is also a **Load** button as a fallback).
- **Your original files are never modified.** XDF Bench works on a copy stored inside the `sessions/` folder.
- Refreshing your browser (while the server is still running) restores your open table, active tab, expanded folders, and filters.
- Restarting the server starts cleanly with no files loaded.
- Once files are loaded, click the `.bin` file name (`▾`) in the top bar to open a dropdown and **upload another `.bin`** (keeps the current `.xdf`; asks for confirmation if there are unexported changes) or **upload another `.xdf`** (keeps the current `.bin` and its edits).
- Click the **✕** next to the file name to close the loaded file (unexported changes will be lost).

### 2. Browsing, Searching & Filtering (Left Sidebar)
- **Search:** type a name or part of a description into *“Search tables...”* (click `✕` to clear).
- **Grouping:** choose how parameters are organized:
  - **Parameter Category (folders)** — grouped into collapsible folders (collapsed by default);
  - **Parameter Type (type)** — grouped into Tables, Scalars, and Flags;
  - **All (flat list)** — a single searchable list.
- Each parameter type has its own icon, and there is a small **copy table name** button next to each item (and in the editor header).
- **Filters:**
  - **Changed only** — shows only tables you have edited.
  - **Differences Only** — appears when File 2 is loaded and shows only tables that differ between the two files.
- The bottom of the sidebar displays how many tables are shown and how many have been modified.

### 3. Editing Tables & Scalars
Above every table you see:
- **Size**, **Unit**, and **MATH** formula (or **Read-only** if the parameter cannot be edited);
- a live **inspector** showing cell coordinates, X/Y axis values, original value, and percentage change (or **Min / Max / Avg** when a block of cells is selected).

**How to edit:**
- **Single cell:** double-click a cell, or press `Enter` / `F2`. Type the new value and press `Enter` (`Esc` cancels).
- **Select a block:** click and drag, `Shift + click`, or `Shift + arrow keys`.
- **Scalars (1×1):** use the interactive **range slider** or type a number and click **Apply**.
- **Bulk math on selected cells:** enter a value and click:
  - `+` (add), `-` (subtract), `*` (multiply), `=` (set exact value),
  - `+%` (increase by %), `-%` (decrease by %).
- **Smooth:** blends sharp steps across the selected cells using their neighbors.
- **Restore original:** resets only the selected cells back to their original values.
- **Copy & Paste:**
  - **Copy selection (`Ctrl+C`)** and **Paste (`Ctrl+V`)** use TSV format (works with Excel, Google Sheets, and TunerPro).
  - **Copy Table** copies the entire table values for pasting straight into TunerPro.
- **Heatmap:** applies a global color scale (blue = low, red = high) across all tables while keeping a visible border on modified cells.
- **Undo / Redo:** up to **50 steps** (`Ctrl+Z` / `Ctrl+Y`).

*Values outside a table's valid hardware range are rejected or clamped so you cannot accidentally write invalid bytes.*

### 4. Interactive 2D / 3D Graph
The graph is hidden by default to keep the workspace clean. Click **3D** in the editor toolbar to open it:
- For **1D tables**, it shows a **2D line chart** (dashed = original, solid = current).
- For **2D maps**, it shows an interactive **3D surface plot** (TunerPro-style):
  - drag to rotate;
  - scroll to zoom;
  - click **Reset view** to return to the default angle.
- **Direct graph editing (`Ctrl + drag`):**
  - hold **`Ctrl`** to highlight vertices;
  - selected cells (and the segments/quads between them) turn **blue**;
  - drag up or down on any blue dot or inside the blue selection to move all selected cells **together** with live table sync (works in both **Edit** and **Side by side** views).
- **Floating window:** drag the graph's title bar to detach it as an always-on-top floating window. Resize it from any of the 8 edges/corners, click **Dock** to put it back below the table, or **✕** to close it.

### 5. Comparing with a Second File (File 2)
Click **⇄ Compare files** in the top bar to load a second `.bin` (and an optional separate `.xdf` if needed) — even before loading a main file.
- **File 2 is strictly read-only** so you cannot accidentally overwrite it.
- Tables are matched by title. Axis or size mismatches are flagged clearly.
- Extra tabs appear in the editor:
  - **Edit** — your editable File 1;
  - **File 2** — read-only reference view (you can still select and copy values);
  - **Side by side** — synchronized view of File 1 and File 2 together, with **`← Copy selected`** and **`← Copy table`** buttons to copy values **from File 2 into File 1**;
  - **Diff (1 - 2)** — displays the cell-by-cell difference between the two files.

### 6. Reviewing Changes, Exporting & Reports
- Click **Changes** in the top bar to see every modified table and its edited cell count. From there you can click **Open** to jump straight to it, or **Restore** to revert that table to original.
- **Export report:** saves a readable summary of all changes as **`.txt`**, **`.md`** (Markdown), or **`.csv`** (choose the format in **⚙ Settings**).
- In **⚙ Settings**, you can also enable **Auto-export Changes report with .bin** so a report is saved automatically every time you export.
- **Export .bin:** prompts you with the checksum warning reminder and downloads `<name>_modified.bin`.
- **View report:** works even **without loading a `.bin`/`.xdf`**. Open any `.txt`, `.md`, or `.csv` report to view a clean, collapsible per-table summary with raised/lowered counts, min/max/average delta, and a **Copy summary** button.

### 7. AI Assistant (Right Sidebar)
Toggle the AI panel using the **AI** button in the top right (or the small edge button when collapsed).

- **Supported providers (under ⚙ Settings):**
  - Local: **LM Studio**, **Ollama**, **llama.cpp** (or any OpenAI-compatible URL).
  - Cloud: **OpenAI**, **Anthropic**, **OpenRouter**.
  - Click **Test connection** to verify the URL and automatically populate available models.
- **API keys:** stored in browser `localStorage` **only if** you check *“Remember key on this computer (unencrypted)”*.
- **Context mode:**
  - **Full** — sends the full table catalog immediately (best for strong/cloud models).
  - **Lite** — sends a much smaller prompt and lets the AI search for tables on demand (faster startup and lower memory usage for local models).
- **Car Profile (`Car`):** store vehicle details (make/model, engine, turbo, fuel, mods, goals) so the AI keeps your setup in mind.
- **Attach Log CSV...:** attach a CSV log file (up to ~20 KB) for the AI to review alongside the tables.
- **Documentation (PDF & JSON):** inside **Settings ▾ → Documentation → Add Documentation**, upload technical **PDF** manuals and structured **JSON** knowledge files.
  - Documents are indexed locally so the AI can search them quickly without reading entire files into memory.
  - Toggle each document on or off with its checkbox, rename it (`✎`), or remove it (`✕`).
  - **PDF indexing** automatically strips repeated headers/footers, fixes broken umlauts/diacritics, and preserves bookmark/outline section names.
  - **JSON indexing** keeps whole records intact (never slicing objects mid-field), balances search results against large PDFs, and feeds compact table descriptions directly into the AI when it inspects a table.
- **Safe edits:** **the AI cannot modify bytes directly.** Any suggested edits appear in a **Proposed changes** box where you choose **Apply all**, **Apply selected**, or **Reject**.
- **Saved chats:** conversations persist automatically across refreshes and restarts with auto-generated titles, a chat switcher dropdown, new chat (`+`), and delete (`✕`).
- **System prompt:** customize the AI's base instructions right inside **⚙ Settings** (`system_prompt.txt`) — changes apply on the next message without restarting.

### 8. Language, Theme & Support
- **Language:** switch in **⚙ Settings → Language / Език** (**English** and **Bulgarian** included). New languages can be added simply by placing a translated JSON file in `lang/`.
- **Theme:** click **☀/🌙** in the top right to switch between Dark and Light modes.
- **♥ Donate:** opens a dialog with support links (placeholder URLs in `index.html` can be replaced with your own).

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Enter` / `F2` / double-click | Edit selected cell |
| `Shift + click` / `Shift + arrows` | Select a block of cells |
| `Ctrl + C` / `Ctrl + V` | Copy / paste selected block (TSV) |
| `Ctrl + Z` | Undo |
| `Ctrl + Y` / `Ctrl + Shift + Z` | Redo |
| `Ctrl + drag` (on graph) | Edit selected point(s) directly |
| `Enter` (in AI chat) | Send message |
| `Shift + Enter` (in AI chat) | New line |
| `Esc` (while AI is responding) | Stop response |

---

## What XDF Bench Does NOT Do (Limitations)

- **Does not verify or correct checksums** — always fix checksums externally before flashing.
- Certain parameter types are **read-only** (floating point, bit flags, bitmasks, custom strides, data over 16 bits, or `MATH` formulas referencing other variables).
- **Axes (X / Y)** cannot be edited.
- **Copy Table** copies table cell values only (no axis labels).
- **Undo / Redo** history lives in memory (up to 50 steps) and resets when the server restarts.
- When using a **cloud AI provider** (OpenAI, Anthropic, OpenRouter), the table data read by the AI, your car profile, and any attached CSV log are sent to that provider.
