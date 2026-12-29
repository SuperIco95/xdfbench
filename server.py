"""Interactive launcher for XDF Bench.

Commands in terminal:
  r  - restart server
  o  - open browser
  q  - stop server and exit
"""
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}"
RESTART_CODE = 75
HERE = Path(__file__).parent


def start_uvicorn():
    return subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app:app", "--host", HOST, "--port", str(PORT)],
        cwd=str(HERE),
    )


def stop_proc(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def print_banner():
    print()
    print("=" * 48)
    print("  XDF Bench")
    print(f"  Running at: {URL}")
    print("=" * 48)
    print("  Commands:  r = restart  |  o = open  |  q = quit")
    print("=" * 48)
    print()


def main():
    stop_event = threading.Event()
    restart_event = threading.Event()

    def input_loop():
        while not stop_event.is_set():
            try:
                cmd = input().strip().lower()
            except (EOFError, KeyboardInterrupt):
                stop_event.set()
                return
            if cmd in ("r", "restart"):
                print("\n[launcher] Restarting server...\n")
                restart_event.set()
            elif cmd in ("o", "open"):
                print(f"[launcher] Opening {URL} ...")
                webbrowser.open(URL)
            elif cmd in ("q", "quit", "exit"):
                print("\n[launcher] Stopping server...\n")
                stop_event.set()
                return

    print_banner()
    first = True
    t = threading.Thread(target=input_loop, daemon=True)
    t.start()

    while not stop_event.is_set():
        proc = start_uvicorn()
        if first:
            first = False
            threading.Timer(1.5, lambda: webbrowser.open(URL)).start()

        while not stop_event.is_set() and not restart_event.is_set():
            rc = proc.poll()
            if rc is not None:
                if rc == RESTART_CODE:
                    print("\n[launcher] Restart requested from web UI. Restarting...\n")
                    break
                print(f"\n[launcher] Server stopped (exit code {rc}).")
                stop_event.set()
                break
            time.sleep(0.25)

        if restart_event.is_set():
            restart_event.clear()
            stop_proc(proc)
            time.sleep(0.3)
        elif stop_event.is_set():
            stop_proc(proc)
            break


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[launcher] Bye!")

