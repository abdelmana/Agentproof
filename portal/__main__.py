"""Lance le portail : `.venv/Scripts/python -m portal` puis http://127.0.0.1:8765."""
import argparse
import sys
import threading
import webbrowser

import uvicorn

from . import settings


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    portal = settings.cfg()["portal"]
    parser = argparse.ArgumentParser(description="Agentproof — portail du crash-test d'agents IA")
    parser.add_argument("--host", default=portal["host"], help="0.0.0.0 to listen on every interface (Docker)")
    parser.add_argument("--port", type=int, default=portal["port"])
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    url = f"http://{'127.0.0.1' if args.host == '0.0.0.0' else args.host}:{args.port}"
    if not settings.WEB_DIST.exists():
        print("⚠ Interface non construite (web/dist absent) : lancez `npm run build` dans web/. L'API fonctionne seule.")
    if portal["open_browser"] and not args.no_browser:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    print(f"Portail : {url}")
    # Un seul processus : la file d'essais et le planificateur vivent dans ce processus.
    uvicorn.run("portal.main:app", host=args.host, port=args.port, workers=1, log_level="info")


if __name__ == "__main__":
    main()
