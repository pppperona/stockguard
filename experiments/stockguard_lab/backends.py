"""Systems under test for the A/B/C experiment (BusinessTech brief, p. 18).

A  - check against *physical* stock only (reservations ignored). No idempotency.
     Each request is serialized by a lock, so the defect is purely logical.
B  - check *available* stock, controlled pause after the read (so both sessions
     see the same stock), then a separate write. No idempotency, no row locks.
C  - the real project backend over HTTP (HttpBackend): whole-order atomic write
     with replay protection.
O  - the oracle behind a global lock: an ideal serial system used only to
     self-test the harness (it must never be judged incorrect).

A and B record every read and write in `rw_log` (time, session, action) so that
a failure can be shown as the exact order of reads and writes.
"""
from __future__ import annotations

import copy
import itertools
import json
import os
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from .oracle import CANCELLED, FINAL_STATUSES, ISSUED, PARTIALLY_ISSUED, RESERVED, Oracle, Resp, ValidationError, aggregate_items

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PRODUCTS_FILE = REPO_ROOT / "data" / "products.json"


def products_file() -> Path:
    return Path(os.environ.get("STOCKGUARD_PRODUCTS_FILE") or DEFAULT_PRODUCTS_FILE)


def load_products() -> list[dict]:
    return json.loads(products_file().read_text(encoding="utf-8"))


class OracleBackend:
    """Mode O: oracle behind a global lock (ideal linearizable system)."""
    name = "O"

    def __init__(self, products: list[dict] | None = None):
        self._products = products
        self._lock = threading.Lock()
        self.reset()

    def reset(self):
        self._o = Oracle(self._products or load_products())

    def create_order(self, items, key):
        with self._lock:
            return self._o.create_order(items, key)

    def issue(self, order_id, items, key):
        with self._lock:
            return self._o.issue(order_id, items, key)

    def cancel(self, order_id, key):
        with self._lock:
            return self._o.cancel(order_id, key)

    def products(self):
        with self._lock:
            return self._o.products()

    def list_orders(self):
        with self._lock:
            return self._o.list_orders()

    def history(self):
        with self._lock:
            return copy.deepcopy(self._o.history)


class _NaiveBase:
    """Shared in-memory store for modes A and B (no idempotency keys, no history)."""
    name = "?"

    def __init__(self, products: list[dict] | None = None, pause: float = 0.0):
        self._products = products
        self.pause = pause
        self._lock = threading.Lock()  # makes a single UPDATE statement atomic, nothing more
        self.reset()

    def reset(self):
        self.stock = {p["sku"]: {"physical": p["physical"], "reserved": 0, "price": p["price"]}
                      for p in (self._products or load_products())}
        self.orders: dict[int, dict] = {}
        self._ids = itertools.count(1)
        self.rw_log: list[dict] = []

    def _rw(self, action: str, target: str, detail: str):
        self.rw_log.append({"t": time.perf_counter(), "session": threading.current_thread().name,
                            "action": action, "target": target, "detail": detail})

    def products(self):
        return {s: {"physical": v["physical"], "reserved": v["reserved"], "available": v["physical"] - v["reserved"]}
                for s, v in self.stock.items()}

    def list_orders(self):
        return [copy.deepcopy(o) for o in self.orders.values()]

    def history(self):
        return None

    @staticmethod
    def _validate(items):
        try:
            return aggregate_items(items), None
        except ValidationError as e:
            return None, Resp(422, {"code": "validation_error", "message": str(e)})

    def _new_order(self, agg):
        with self._lock:
            oid = next(self._ids)
            lines = [{"sku": s, "quantity": q, "issued": 0, "reserved": q, "unit_price": self.stock[s]["price"]}
                     for s, q in sorted(agg.items())]
            order = {"id": oid, "status": RESERVED, "total": sum(l["quantity"] * l["unit_price"] for l in lines),
                     "items": lines}
            self.orders[oid] = order
            for s, q in sorted(agg.items()):
                self.stock[s]["reserved"] += q  # UPDATE stock SET reserved = reserved + q
                self._rw("write", s, f"reserved += {q} -> {self.stock[s]['reserved']} (order {oid})")
            return Resp(201, copy.deepcopy(order))

    def _apply_issue(self, o, lines, agg):
        with self._lock:
            for s, q in sorted(agg.items()):
                lines[s]["issued"] += q
                lines[s]["reserved"] -= q
                self.stock[s]["physical"] -= q
                self.stock[s]["reserved"] -= q
                self._rw("write", s, f"physical -= {q} -> {self.stock[s]['physical']}, "
                                     f"reserved -= {q} -> {self.stock[s]['reserved']} (order {o['id']})")
            if all(l["reserved"] <= 0 for l in o["items"]):
                o["status"] = ISSUED
            elif any(l["issued"] > 0 for l in o["items"]):
                o["status"] = PARTIALLY_ISSUED
            return Resp(200, copy.deepcopy(o))

    def _apply_cancel(self, o, to_release):
        with self._lock:
            for l in o["items"]:
                q = to_release[l["sku"]]
                l["reserved"] -= q
                self.stock[l["sku"]]["reserved"] -= q
                self._rw("write", l["sku"], f"reserved -= {q} -> {self.stock[l['sku']]['reserved']} "
                                           f"(cancel order {o['id']})")
            o["status"] = CANCELLED
            return Resp(200, copy.deepcopy(o))

    def _check_issue(self, order_id, agg, err):
        o = self.orders.get(order_id)
        if o is None:
            return None, None, Resp(404, {"code": "not_found"})
        self._rw("read", f"order {order_id}", f"status={o['status']} reserved="
                 + ",".join(f"{l['sku']}:{l['reserved']}" for l in o["items"]))
        if o["status"] in FINAL_STATUSES:
            return None, None, Resp(409, {"code": "invalid_state"})
        if err:
            return None, None, err
        lines = {l["sku"]: l for l in o["items"]}
        if any(s not in lines for s in agg):
            return None, None, Resp(422, {"code": "sku_not_in_order"})
        if any(q > lines[s]["reserved"] for s, q in agg.items()):
            return None, None, Resp(409, {"code": "insufficient_reserved"})
        return o, lines, None

    def _check_cancel(self, order_id):
        o = self.orders.get(order_id)
        if o is None:
            return None, Resp(404, {"code": "not_found"})
        self._rw("read", f"order {order_id}", f"status={o['status']} reserved="
                 + ",".join(f"{l['sku']}:{l['reserved']}" for l in o["items"]))
        if o["status"] in FINAL_STATUSES:
            return None, Resp(409, {"code": "invalid_state"})
        return o, None


class NaivePhysicalBackend(_NaiveBase):
    """Mode A: availability = physical stock, reservations ignored. Serialized by a lock."""
    name = "A"

    def __init__(self, products=None, pause: float = 0.0):
        super().__init__(products, pause)
        self._big = threading.Lock()

    def create_order(self, items, key):
        agg, err = self._validate(items)
        if err:
            return err
        with self._big:
            if any(s not in self.stock for s in agg):
                return Resp(422, {"code": "unknown_sku"})
            for s in sorted(agg):
                self._rw("read", s, f"physical={self.stock[s]['physical']} (reserved ignored)")
            deficits = [{"sku": s, "requested": q, "available": self.stock[s]["physical"],
                         "shortage": q - self.stock[s]["physical"]}
                        for s, q in sorted(agg.items()) if q > self.stock[s]["physical"]]
            if deficits:
                return Resp(409, {"code": "insufficient_stock", "deficits": deficits})
            return self._new_order(agg)

    def issue(self, order_id, items, key):
        agg, err = self._validate(items)
        with self._big:
            o, lines, bad = self._check_issue(order_id, agg, err)
            return bad or self._apply_issue(o, lines, agg)

    def cancel(self, order_id, key):
        with self._big:
            o, bad = self._check_cancel(order_id)
            return bad or self._apply_cancel(o, {l["sku"]: l["reserved"] for l in o["items"]})


class CheckThenWriteBackend(_NaiveBase):
    """Mode B: read available -> sleep(pause) -> separate write. No lock around the pair."""
    name = "B"

    def create_order(self, items, key):
        agg, err = self._validate(items)
        if err:
            return err
        if any(s not in self.stock for s in agg):
            return Resp(422, {"code": "unknown_sku"})
        snapshot = {}
        for s in sorted(agg):  # SELECT physical - reserved
            snapshot[s] = self.stock[s]["physical"] - self.stock[s]["reserved"]
            self._rw("read", s, f"available={snapshot[s]}")
        deficits = [{"sku": s, "requested": q, "available": snapshot[s], "shortage": q - snapshot[s]}
                    for s, q in sorted(agg.items()) if q > snapshot[s]]
        if deficits:
            return Resp(409, {"code": "insufficient_stock", "deficits": deficits})
        time.sleep(self.pause)  # controlled pause after the read
        return self._new_order(agg)  # write without re-check

    def issue(self, order_id, items, key):
        agg, err = self._validate(items)
        o, lines, bad = self._check_issue(order_id, agg, err)
        if bad:
            return bad
        time.sleep(self.pause)
        return self._apply_issue(o, lines, agg)

    def cancel(self, order_id, key):
        o, bad = self._check_cancel(order_id)
        if bad:
            return bad
        to_release = {l["sku"]: l["reserved"] for l in o["items"]}
        time.sleep(self.pause)
        return self._apply_cancel(o, to_release)


class BackendUnavailable(RuntimeError):
    pass


class HttpBackend:
    """Mode C: the real StockGuard backend, accessed strictly through docs/api-contract.md.

    Every call opens its own HTTP connection (independent client sessions).
    """
    name = "C"

    def __init__(self, base_url: str | None = None, prefix: str | None = None, timeout: float = 15.0):
        base_url = base_url or os.environ.get("STOCKGUARD_BASE_URL")
        if not base_url:
            raise BackendUnavailable("STOCKGUARD_BASE_URL is not set")
        self.root = base_url.rstrip("/") + (prefix if prefix is not None else os.environ.get("STOCKGUARD_API_PREFIX", "/api"))
        self.timeout = timeout

    def _call(self, method: str, path: str, body: Any = None, key: str | None = None) -> Resp:
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(self.root + path, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if key is not None:
            req.add_header("Idempotency-Key", key)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                raw, status = r.read(), r.status
        except urllib.error.HTTPError as e:
            raw, status = e.read(), e.code
        except (urllib.error.URLError, OSError) as e:
            return Resp(0, {"code": "transport_error", "message": str(e)})
        try:
            parsed = json.loads(raw) if raw else None
        except ValueError:
            parsed = {"raw": raw.decode("utf-8", "replace")}
        return Resp(status, parsed)

    def ping(self):
        r = self._call("GET", "/products")
        if r.status != 200:
            raise BackendUnavailable(f"GET {self.root}/products -> {r.status} {r.body}")

    def reset(self):
        r = self._call("POST", "/demo/reset", {})
        if not r.ok:
            raise BackendUnavailable(f"POST /demo/reset -> {r.status} {r.body}")
        expected = {p["sku"]: (p["physical"], p["price"]) for p in load_products()}
        got = self._call("GET", "/products")
        actual = {p["sku"]: (p["physical"], p["price"]) for p in (got.body or [])}
        reserved = sum(p.get("reserved", 0) for p in (got.body or []))
        if actual != expected or reserved:
            raise BackendUnavailable(f"reset did not restore {products_file().name}: {got.body}")

    def create_order(self, items, key):
        return self._call("POST", "/orders", {"items": items}, key)

    def issue(self, order_id, items, key):
        return self._call("POST", f"/orders/{order_id}/issue", {"items": items}, key)

    def cancel(self, order_id, key):
        return self._call("POST", f"/orders/{order_id}/cancel", {}, key)

    def products(self):
        r = self._call("GET", "/products")
        return {p["sku"]: {"physical": p["physical"], "reserved": p["reserved"], "available": p.get("available")}
                for p in r.body}

    def list_orders(self):
        r = self._call("GET", "/orders")
        return r.body if r.ok else []

    def get_order(self, order_id):
        return self._call("GET", f"/orders/{order_id}")

    def history(self):
        r = self._call("GET", "/history")
        return r.body if r.ok else None


def make_backend(mode: str, pause: float = 0.05, base_url: str | None = None):
    mode = mode.upper()
    if mode == "A":
        return NaivePhysicalBackend(pause=pause)
    if mode == "B":
        return CheckThenWriteBackend(pause=pause)
    if mode == "C":
        b = HttpBackend(base_url)
        b.ping()
        return b
    if mode == "O":
        return OracleBackend()
    raise ValueError(mode)
