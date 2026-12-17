"""Starts the portal: `.venv/Scripts/python -m portal`, then open http://127.0.0.1:8765."""
import argparse
import sys
import threading
import webbrowser

import uvicorn

from . import settings


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    portal = settings.cfg()["portal"]
    parser = argparse.ArgumentParser(description="Agentproof — AI agent crash-test portal")
    parser.add_argument("--host", default=portal["host"], help="0.0.0.0 to listen on every interface (Docker)")
    parser.add_argument("--port", type=int, default=portal["port"])
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    url = f"http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{args.port}"
    if not settings.WEB_DIST.exists():
        print("⚠ UI not built (web/dist missing): run `npm run build` in web/. The API works on its own.")
    if portal["open_browser"] and not args.no_browser:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    print(f"Portal: {url}")
    # Single process: the run queue and the scheduler live in this process.
    uvicorn.run("portal.main:app", host=args.host, port=args.port, workers=1, log_level="info")


if __name__ == "__main__":
    main()
