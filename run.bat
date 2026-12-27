@echo off
cd /d "%~dp0"
if not exist .venv python -m venv .venv
.venv\Scripts\pip install -q -r requirements.txt || exit /b 1
start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:8765"
.venv\Scripts\python -m uvicorn app:app --host 127.0.0.1 --port 8765
