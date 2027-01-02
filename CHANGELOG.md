# Changelog

All notable changes to **XDF Bench** are documented in this file.

## [2027-01-02]

### Added
- **Redesigned Settings**: Organized into 5 categories (*General*, *AI*, *Prompt*, *Reports*, and *System*) with theme selection, a toggleable warning bar, and options to show or hide top bar buttons (moved to an overflow menu) and editor toolbar tools.
- **Table Pinning**: Star important tables in the sidebar, filter by *Pinned only*, keep pins when swapping files, and let the AI assistant pin/unpin tables automatically.
- **Interpolation Tool**: Linear 1D and bilinear 2D interpolation across selected cells.
- **Axis Arrows & Table Info**: Optional X/Y axis arrows with units around maps and optional table metadata pills (size, unit, math, read-only status).
- **Tabbed AI Panel**: Split the AI panel header into *Chat/Car* and *Docs* tabs, with collapsible chat and car profile lists, inline delete buttons, and a quick edge button to reopen the panel.
- **Thinking Timer**: Shows elapsed thinking time while the AI assistant is generating a response.

### Improved
- **Smarter AI Search & Reliability**: Category-aware table search, better handling of long tool calls, duplicate-call loop protection, Anthropic prompt caching, and improved multi-turn conversation history.
- **Graph View**: Better inspector placement when switching between docked and floating modes, plus min/max limits shown in the 3D footer.

## [2026-12-30]

### Added
- **Excel Export (`.xlsx`)**: Export calibrations as a multi-sheet workbook with an index sheet and highlighted modified cells.
- **JSON Export & Import**: Export tables as AI-friendly JSON and selectively import changes with mismatch warnings.
- **User Manuals**: Added English and Bulgarian user guides.

### Changed
- Consolidated `.bin`, `.xlsx`, `.json`, and JSON import actions under the Export menu.

## [2026-12-29]

### Added
- **PDF & JSON Documentation Search**: Upload reference PDFs and JSON knowledge files for AI-assisted lookup and table context.
- **Side-by-Side Comparison**: Compare File 1 and File 2 next to each other and copy cells from File 2 into File 1 (File 2 stays read-only).
- **CSV Log Viewer & Map Trace**: Open `.csv` logs, plot up to 3 channels with stats, and overlay visited cells onto maps.
- **Report Viewer**: Open and inspect `.txt`, `.md`, and `.csv` change reports with delta summaries.
- **Persistent AI Chats**: Saved conversations with automatic titles.
- **Interactive Launcher**: One-click start scripts (`run.bat` / `run.sh`) with quick restart and stop commands.
