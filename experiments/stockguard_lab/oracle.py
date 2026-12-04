"""Independent sequential reference model (oracle) of StockGuard API contract v1.

Written only from docs/api-contract.md. It shares no code with backend/ and is
not thread-safe on purpose: it defines what a *serial* execution must return.
"""
from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from typing import Any

RESERVED = "reserved"
PARTIALLY_ISSUED = "partially_issued"
ISSUED = "issued"
CANCELLED = "cancelled"
FINAL_STATUSES = (ISSUED, CANCELLED)


@dataclass
class Resp:
    status: int
    body: Any = None

    @property
    def ok(self) -> bool:
        return 200 <= self.status < 300


class ValidationError(Exception):
    pass


def canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def aggregate_items(items: Any) -> dict[str, int]:
    """Validate an items list and sum duplicate SKUs (contract: aggregate duplicates)."""
    if not isinstance(items, list) or not items:
        raise ValidationError("items must be a non-empty list")
    agg: dict[str, int] = {}
    for it in items:
        if not isinstance(it, dict):
            raise ValidationError("item must be an object")
        sku, qty = it.get("sku"), it.get("quantity")
        if not isinstance(sku, str) or not sku:
            raise ValidationError("sku must be a non-empty string")
        if isinstance(qty, bool) or not isinstance(qty, int) or qty <= 0:
            raise ValidationError("quantity must be a positive integer")
        agg[sku] = agg.get(sku, 0) + qty
    return agg


class Oracle:
    """Serial reference implementation of the contract (in-memory)."""

    def __init__(self, products: list[dict]):
        self.stock = {
            p["sku"]: {"name": p["name"], "physical": p["physical"], "reserved": 0, "price": p["price"]}
            for p in products
        }
        self.orders: dict[int, dict] = {}
        self.keys: dict[str, tuple[str, Resp]] = {}
        self.history: list[dict] = []
        self._next_id = 1

    # ---------------- read side ----------------
    def products(self) -> dict[str, dict]:
        return {
            sku: {"physical": s["physical"], "reserved": s["reserved"], "available": s["physical"] - s["reserved"]}
            for sku, s in self.stock.items()
        }

    def order(self, order_id: int) -> dict | None:
        o = self.orders.get(order_id)
        return copy.deepcopy(o) if o else None

    def list_orders(self) -> list[dict]:
        return [copy.deepcopy(o) for o in self.orders.values()]

    # ---------------- idempotency ----------------
    def _idem_lookup(self, key: str | None, operation: str, target: Any, payload: Any):
        if not key:
            return Resp(422, {"code": "idempotency_key_required"}), None
        sig = canonical({"op": operation, "target": target, "payload": payload})
        if key in self.keys:
            stored_sig, stored = self.keys[key]
            if stored_sig == sig:
                return copy.deepcopy(stored), None  # replay original response
            return Resp(409, {"code": "idempotency_key_conflict"}), None
        return None, sig

    def _remember(self, key: str, sig: str, resp: Resp) -> Resp:
        # Only successful results are persisted (same transaction as the mutation).
        self.keys[key] = (sig, copy.deepcopy(resp))
        return resp

    def _log(self, order_id: int, operation: str, deltas: dict[str, tuple[int, int]]):
        self.history.append({
            "order_id": order_id,
            "operation": operation,
            "items": [{"sku": s, "physical_delta": p, "reserved_delta": r} for s, (p, r) in sorted(deltas.items())],
        })

    @staticmethod
    def _status_of(order: dict) -> str:
        issued = sum(l["issued"] for l in order["items"])
        remaining = sum(l["reserved"] for l in order["items"])
        if remaining == 0:
            return ISSUED
        return PARTIALLY_ISSUED if issued > 0 else RESERVED

    # ---------------- mutations ----------------
    def create_order(self, items: Any, key: str | None) -> Resp:
        pre, sig = self._idem_lookup(key, "create", None, items)
        if pre:
            return pre
        try:
            agg = aggregate_items(items)
        except ValidationError as e:
            return Resp(422, {"code": "validation_error", "message": str(e)})
        unknown = sorted(s for s in agg if s not in self.stock)
        if unknown:
            return Resp(422, {"code": "unknown_sku", "skus": unknown})
        deficits = []
        for sku in sorted(agg):
            s = self.stock[sku]
            available = s["physical"] - s["reserved"]
            if agg[sku] > available:
                deficits.append({"sku": sku, "requested": agg[sku], "available": available,
                                 "shortage": agg[sku] - available})
        if deficits:
            return Resp(409, {"code": "insufficient_stock", "message": "insufficient stock", "deficits": deficits})
        oid = self._next_id
        self._next_id += 1
        lines = []
        for sku in sorted(agg):
            self.stock[sku]["reserved"] += agg[sku]
            lines.append({"sku": sku, "quantity": agg[sku], "issued": 0, "reserved": agg[sku],
                          "unit_price": self.stock[sku]["price"]})
        order = {"id": oid, "status": RESERVED,
                 "total": sum(l["quantity"] * l["unit_price"] for l in lines), "items": lines}
        self.orders[oid] = order
        self._log(oid, "reserve", {s: (0, q) for s, q in agg.items()})
        return self._remember(key, sig, Resp(201, copy.deepcopy(order)))

    def issue(self, order_id: int, items: Any, key: str | None) -> Resp:
        pre, sig = self._idem_lookup(key, "issue", order_id, items)
        if pre:
            return pre
        order = self.orders.get(order_id)
        if order is None:
            return Resp(404, {"code": "not_found"})
        if order["status"] in FINAL_STATUSES:
            return Resp(409, {"code": "invalid_state", "status": order["status"]})
        try:
            agg = aggregate_items(items)
        except ValidationError as e:
            return Resp(422, {"code": "validation_error", "message": str(e)})
        lines = {l["sku"]: l for l in order["items"]}
        foreign = sorted(s for s in agg if s not in lines)
        if foreign:
            return Resp(422, {"code": "sku_not_in_order", "skus": foreign})
        over = [s for s in sorted(agg) if agg[s] > lines[s]["reserved"]]
        if over:
            return Resp(409, {"code": "insufficient_reserved", "skus": over})
        for sku, q in agg.items():
            lines[sku]["issued"] += q
            lines[sku]["reserved"] -= q
            self.stock[sku]["physical"] -= q
            self.stock[sku]["reserved"] -= q
        order["status"] = self._status_of(order)
        self._log(order_id, "issue", {s: (-q, -q) for s, q in agg.items()})
        return self._remember(key, sig, Resp(200, copy.deepcopy(order)))

    def cancel(self, order_id: int, key: str | None) -> Resp:
        pre, sig = self._idem_lookup(key, "cancel", order_id, {})
        if pre:
            return pre
        order = self.orders.get(order_id)
        if order is None:
            return Resp(404, {"code": "not_found"})
        if order["status"] in FINAL_STATUSES:
            return Resp(409, {"code": "invalid_state", "status": order["status"]})
        deltas = {}
        for l in order["items"]:
            if l["reserved"]:
                self.stock[l["sku"]]["reserved"] -= l["reserved"]
                deltas[l["sku"]] = (0, -l["reserved"])
                l["reserved"] = 0
        order["status"] = CANCELLED
        self._log(order_id, "cancel", deltas)
        return self._remember(key, sig, Resp(200, copy.deepcopy(order)))
