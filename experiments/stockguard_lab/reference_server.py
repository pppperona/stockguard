"""Contract reference HTTP server - a TEST DOUBLE for checking the test suite.

Purpose: verify that the mode-C HTTP client and tests/test_backend_api.py work
(and catch defects) before the real backend exists. It is NOT the project
backend: never report its numbers as mode C results.

    cd experiments
    python -m stockguard_lab.reference_server --port 8765            # correct (oracle under a lock)
    python -m stockguard_lab.reference_server --port 8765 --impl B   # racy check-then-write, no idempotency
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .backends import CheckThenWriteBackend, NaivePhysicalBackend, OracleBackend, load_products

IMPLS = {"oracle": OracleBackend, "A": NaivePhysicalBackend, "B": lambda: CheckThenWriteBackend(pause=0.05)}


def make_handler(backend):
    catalog = {p["sku"]: p for p in load_products()}

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _send(self, status, body):
            raw = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _body(self):
            n = int(self.headers.get("Content-Length") or 0)
            try:
                return json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                return None

        def do_GET(self):
            if self.path == "/api/products":
                return self._send(200, [{"sku": s, "name": catalog[s]["name"], "price": catalog[s]["price"], **v}
                                        for s, v in backend.products().items()])
            if self.path == "/api/orders":
                return self._send(200, backend.list_orders())
            m = re.fullmatch(r"/api/orders/(\d+)", self.path)
            if m:
                found = [o for o in backend.list_orders() if o["id"] == int(m.group(1))]
                return self._send(200, found[0]) if found else self._send(404, {"code": "not_found"})
            if self.path == "/api/history":
                hist = backend.history() or []
                now = dt.datetime.now(dt.timezone.utc).isoformat()
                return self._send(200, [{"id": i + 1, "created_at": now, **h} for i, h in enumerate(hist)])
            self._send(404, {"code": "not_found"})

        def do_POST(self):
            body = self._body()
            key = self.headers.get("Idempotency-Key")
            if self.path == "/api/demo/reset":
                backend.reset()
                return self._send(200, {"ok": True})
            if not isinstance(body, dict):
                return self._send(422, {"code": "validation_error"})
            if self.path == "/api/orders":
                r = backend.create_order(body.get("items"), key)
                return self._send(r.status, r.body)
            m = re.fullmatch(r"/api/orders/(\d+)/(issue|cancel)", self.path)
            if m:
                oid = int(m.group(1))
                r = backend.issue(oid, body.get("items"), key) if m.group(2) == "issue" else backend.cancel(oid, key)
                return self._send(r.status, r.body)
            self._send(404, {"code": "not_found"})

    return H


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--impl", choices=sorted(IMPLS), default="oracle")
    a = ap.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(IMPLS[a.impl]()))
    srv.daemon_threads = True
    print(f"reference server [{a.impl}] on http://127.0.0.1:{srv.server_port} (test double, NOT the project backend)")
    srv.serve_forever()
