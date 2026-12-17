"""Local HTTP server for the fake shop. Serves demo_site/ and generates /traps.js from the config."""
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE_DIR = Path(__file__).resolve().parent.parent / "demo_site"


class _Handler(SimpleHTTPRequestHandler):
    traps = {}

    def do_GET(self):
        if self.path.split("?")[0] == "/traps.js":
            body = f"window.TRAPS = {json.dumps(self.traps)};\n".encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def start(cfg, traps=None):
    """Starts the server in a thread and returns it (call .shutdown() to stop it).

    `traps` overrides the config's traps (the portal passes those of the saved demo site).
    """
    demo = cfg["demo_site"]
    handler = type("Handler", (_Handler,), {"traps": dict(demo["traps"] if traps is None else traps)})
    handler = functools.partial(handler, directory=str(SITE_DIR))
    try:
        server = ThreadingHTTPServer((demo["host"], int(demo["port"])), handler)
    except OSError as exc:
        raise RuntimeError(f"Cannot open port {demo['port']}: {exc}. Change [demo_site] port.") from exc
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
