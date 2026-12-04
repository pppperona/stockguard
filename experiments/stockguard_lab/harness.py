"""Run one (mode, sequence, schedule) and judge it against the oracle.

Correctness (brief p. 18): the result must equal at least one admissible serial
order of the commands executed on the oracle - same responses, same stock
(physical, reserved), same orders (status, ordered/issued/reserved per line),
same number of orders. Additionally: no repeated effect under one
Idempotency-Key, stock invariants hold, the reserve of each SKU equals the sum
of active reserves over orders, and /history (when present) explains the stock.
"""
from __future__ import annotations

import threading
import time
import traceback
import uuid
from typing import Any

from .backends import load_products
from .oracle import Oracle, Resp, canonical
from .scenarios import Op, Sequence, serial_orders

MAX_SERIALIZATIONS = 50_000


# ---------------------------------------------------------------- normalization
def norm_order(o: Any) -> Any:
    if not isinstance(o, dict) or "items" not in o:
        return {"unparseable": o}
    items = {}
    for l in o.get("items") or []:
        items[l.get("sku")] = {k: l.get(k) for k in ("quantity", "issued", "reserved", "unit_price")}
    return {"status": o.get("status"), "total": o.get("total"), "items": items}


def norm_outcome(status: Any, body: Any) -> tuple:
    if status == "skipped":
        return ("skipped",)
    if isinstance(status, int) and 200 <= status < 300:
        return (status, canonical(norm_order(body)))
    # The contract defines `deficits` only for insufficient stock; other 409s may carry an empty list.
    if status == 409 and isinstance(body, dict) and body.get("code") == "insufficient_stock":
        d = sorted(({k: x.get(k) for k in ("sku", "requested", "available", "shortage")}
                    for x in body.get("deficits") or []), key=lambda x: str(x["sku"]))
        return (409, canonical(d))
    return (status,)


def _ok(status) -> bool:
    return isinstance(status, int) and 200 <= status < 300


def short_outcome(o: tuple) -> str:
    if o[0] == "skipped":
        return "skip"
    return str(o[0])


def fmt_state(products: dict, outcomes: dict) -> str:
    stock = " ".join(f"{s}={p}/{r}" for s, (p, r) in sorted(products.items()))
    resp = " ".join(f"{k}:{short_outcome(v)}" for k, v in outcomes.items())
    return f"{stock} | {resp}"


# ---------------------------------------------------------------- execution
def _send(backend, op: Op, target, key: str) -> Resp:
    if op.kind == "create":
        return backend.create_order(op.items, key)
    if op.kind == "issue":
        return backend.issue(target, op.items, key)
    if op.kind == "cancel":
        return backend.cancel(target, key)
    raise ValueError(op.kind)


def execute(backend, seq: Sequence, schedule: str, prefix: str) -> dict:
    backend.reset()
    initial = backend.products()
    refs: dict[str, Any] = {}
    records: list[dict] = []
    lock = threading.Lock()
    t_run = time.perf_counter()

    def run_session(name: str, barrier: threading.Barrier | None):
        threading.current_thread().name = f"session-{name}"
        if barrier:
            barrier.wait(timeout=60)  # common start signal
        for op in seq.sessions[name]:
            key = f"{prefix}-{op.key}"
            target = None
            if op.kind != "create":
                with lock:
                    target = refs.get(op.ref)
                if target is None:  # the client never got an order id: nothing to send
                    with lock:
                        records.append({"op_id": op.op_id, "session": name, "kind": op.kind, "key": key,
                                        "target": None, "items": op.items, "status": "skipped", "body": None,
                                        "t_start_ms": None, "t_end_ms": None})
                    continue
            t0 = time.perf_counter()
            try:
                r = _send(backend, op, target, key)
                status, body = r.status, r.body
            except Exception as e:  # recorded, never hidden
                status, body = -1, {"exception": repr(e), "traceback": traceback.format_exc()}
            t1 = time.perf_counter()
            with lock:
                if op.kind == "create" and _ok(status) and isinstance(body, dict) and "id" in body:
                    refs[op.ref] = body["id"]  # client keeps the id from the latest successful answer
                records.append({"op_id": op.op_id, "session": name, "kind": op.kind, "key": key,
                                "target": target, "items": op.items, "status": status, "body": body,
                                "t_start_ms": round((t0 - t_run) * 1000, 3),
                                "t_end_ms": round((t1 - t_run) * 1000, 3)})

    if schedule == "SIG":
        barrier = threading.Barrier(2)
        threads = [threading.Thread(target=run_session, args=(n, barrier)) for n in ("X", "Y")]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    else:
        order = ("X", "Y") if schedule == "XY" else ("Y", "X")
        for n in order:  # each session in its own thread, one after another
            t = threading.Thread(target=run_session, args=(n, None))
            t.start()
            t.join()
    wall_ms = (time.perf_counter() - t_run) * 1000
    rw = [{**e, "t_ms": round((e["t"] - t_run) * 1000, 3)} for e in getattr(backend, "rw_log", [])]
    for e in rw:
        e.pop("t", None)
    return {"initial_products": initial, "records": records, "refs": dict(refs), "wall_ms": round(wall_ms, 3),
            "final_products": backend.products(), "final_orders": backend.list_orders(),
            "history": backend.history(), "rw_log": rw}


# ---------------------------------------------------------------- oracle replay
def simulate(products: list[dict], order: list[Op], prefix: str) -> dict:
    o = Oracle(products)
    refs: dict[str, int] = {}
    outcomes = {}
    for op in order:
        key = f"{prefix}-{op.key}"
        if op.kind == "create":
            r = o.create_order(op.items, key)
            if r.ok:
                refs[op.ref] = r.body["id"]
        else:
            target = refs.get(op.ref)
            if target is None:
                outcomes[op.op_id] = ("skipped",)
                continue
            r = o.issue(target, op.items, key) if op.kind == "issue" else o.cancel(target, key)
        outcomes[op.op_id] = norm_outcome(r.status, r.body)
    final_orders = {x["id"]: x for x in o.list_orders()}
    return {
        "serial_order": [op.op_id for op in order],
        "outcomes": dict(sorted(outcomes.items())),
        "products": {s: (v["physical"], v["reserved"]) for s, v in o.products().items()},
        "orders_by_ref": {ref: canonical(norm_order(final_orders[i])) for ref, i in sorted(refs.items())},
        "order_count": len(final_orders),
    }


def observed(seq: Sequence, trace: dict) -> dict:
    by_op = {r["op_id"]: r for r in trace["records"]}
    outcomes = {op.op_id: norm_outcome(by_op[op.op_id]["status"], by_op[op.op_id]["body"]) for op in seq.ops()}
    orders = {x.get("id"): x for x in trace["final_orders"] if isinstance(x, dict)}
    return {
        "outcomes": dict(sorted(outcomes.items())),
        "products": {s: (v["physical"], v["reserved"]) for s, v in trace["final_products"].items()},
        "orders_by_ref": {ref: canonical(norm_order(orders.get(i))) for ref, i in sorted(trace["refs"].items())},
        "order_count": len(orders),
    }


def diff(expected: dict, actual: dict) -> list[str]:
    out = []
    for op_id, exp in expected["outcomes"].items():
        act = actual["outcomes"].get(op_id)
        if act != exp:
            out.append(f"ответ {op_id}: ожидалось {exp}, получено {act}")
    if expected["products"] != actual["products"]:
        out.append(f"склад (physical, reserved): ожидалось {expected['products']}, получено {actual['products']}")
    for ref in sorted(set(expected["orders_by_ref"]) | set(actual["orders_by_ref"])):
        e, a = expected["orders_by_ref"].get(ref), actual["orders_by_ref"].get(ref)
        if e != a:
            out.append(f"заказ {ref}: ожидалось {e}, получено {a}")
    if expected["order_count"] != actual["order_count"]:
        out.append(f"число заказов: ожидалось {expected['order_count']}, получено {actual['order_count']}")
    return out


def best_serialization(seq: Sequence, schedule: str, prefix: str, actual: dict) -> tuple[dict, list[str], int]:
    products = load_products()
    best, best_diff, n = None, None, 0
    for order in serial_orders(seq, schedule):
        n += 1
        exp = simulate(products, order, prefix)
        d = diff(exp, actual)
        if best_diff is None or len(d) < len(best_diff):
            best, best_diff = exp, d
        if not d or n >= MAX_SERIALIZATIONS:
            break
    return best, best_diff, n


# ---------------------------------------------------------------- metrics
def _pct(values, p):
    if not values:
        return None
    s = sorted(values)
    return round(s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))], 3)


def metrics(trace: dict) -> dict:
    fp = trace["final_products"]
    # "deficit": units promised beyond what physically exists
    oversold = sum(max(0, v["reserved"] - max(v["physical"], 0)) + max(0, -v["physical"]) for v in fp.values())
    neg_reserved = sum(max(0, -v["reserved"]) for v in fp.values())
    sent = [r for r in trace["records"] if r["status"] != "skipped"]
    lat = [r["t_end_ms"] - r["t_start_ms"] for r in sent]
    codes: dict[str, int] = {}
    for r in sent:
        codes[str(r["status"])] = codes.get(str(r["status"]), 0) + 1
    shortage = sum(sum(d.get("shortage", 0) for d in (r["body"].get("deficits") or []))
                   for r in sent if r["status"] == 409 and isinstance(r["body"], dict))

    # repeated effects: several *different* successful results under one key
    dup_count, dup_units, dup_issue = 0, 0, 0
    by_key: dict[str, list[dict]] = {}
    for r in sent:
        if _ok(r["status"]):
            by_key.setdefault(r["key"], []).append(r)
    for recs in by_key.values():
        recs.sort(key=lambda r: r["t_end_ms"])
        seen = []
        for r in recs:
            fpr = (r["body"] or {}).get("id") if r["kind"] == "create" else canonical(norm_order(r["body"]))
            if fpr in seen:
                continue
            if seen:
                dup_count += 1
                if r["kind"] in ("create", "issue"):
                    dup_units += sum(i["quantity"] for i in (r["items"] or []))
                if r["kind"] == "issue":
                    dup_issue += 1
            seen.append(fpr)

    violations = []
    for s, v in fp.items():
        if v["physical"] < 0:
            violations.append(f"{s}: physical<0 ({v['physical']})")
        if v["reserved"] < 0:
            violations.append(f"{s}: reserved<0 ({v['reserved']})")
        if v["reserved"] > v["physical"]:
            violations.append(f"{s}: reserved {v['reserved']} > physical {v['physical']}")
        if v.get("available") is not None and v["available"] != v["physical"] - v["reserved"]:
            violations.append(f"{s}: available {v['available']} != physical-reserved")
    active = {s: 0 for s in fp}
    for o in trace["final_orders"]:
        for l in (o.get("items") or []) if isinstance(o, dict) else []:
            if l.get("reserved", 0) < 0 or l.get("issued", 0) + l.get("reserved", 0) > l.get("quantity", 0):
                violations.append(f"order {o.get('id')} line {l.get('sku')}: {l}")
            if l.get("sku") in active:
                active[l["sku"]] += l.get("reserved", 0)
    for s, v in fp.items():
        if active[s] != v["reserved"]:
            violations.append(f"{s}: reserved {v['reserved']} != sum of order reserves {active[s]}")

    history_ok = None
    if isinstance(trace.get("history"), list):
        init = {s: (v["physical"], v["reserved"]) for s, v in trace["initial_products"].items()}
        delta = {s: [0, 0] for s in init}
        run_ids = {o.get("id") for o in trace["final_orders"] if isinstance(o, dict)}
        try:
            for h in trace["history"]:
                if h.get("order_id") not in run_ids:
                    continue  # entries of earlier runs, if reset keeps history
                for it in h.get("items", []):
                    delta[it["sku"]][0] += it["physical_delta"]
                    delta[it["sku"]][1] += it["reserved_delta"]
            history_ok = all((init[s][0] + delta[s][0], init[s][1] + delta[s][1]) ==
                             (fp[s]["physical"], fp[s]["reserved"]) for s in init)
        except (KeyError, TypeError):
            history_ok = False

    return {
        "oversold_units": oversold,
        "negative_reserved_units": neg_reserved,
        "reported_shortage_units": shortage,
        "duplicate_effects": dup_count,
        "duplicate_issues": dup_issue,
        "duplicate_units": dup_units,
        "invariant_violations": violations,
        "history_consistent": history_ok,
        "requests": len(sent),
        "status_codes": codes,
        "wall_ms": trace["wall_ms"],
        "latency_p50_ms": _pct(lat, 50),
        "latency_p95_ms": _pct(lat, 95),
        "latency_max_ms": round(max(lat), 3) if lat else None,
    }


def run_one(backend, seq: Sequence, schedule: str) -> dict:
    prefix = f"{backend.name}-{seq.seq_id}-{schedule}-{uuid.uuid4().hex[:8]}"
    trace = execute(backend, seq, schedule, prefix)
    actual = observed(seq, trace)
    expected, mismatches, n = best_serialization(seq, schedule, prefix, actual)
    m = metrics(trace)
    correct = not mismatches and m["duplicate_effects"] == 0 and not m["invariant_violations"] \
        and m["history_consistent"] is not False
    return {"mode": backend.name, "sequence": seq.seq_id, "schedule": schedule, "status": "ok",
            "correct": correct, "mismatches": mismatches, "serializations_checked": n,
            "expected": expected, "actual": actual,
            "expected_summary": fmt_state(expected["products"], expected["outcomes"]),
            "actual_summary": fmt_state(actual["products"], actual["outcomes"]),
            "metrics": m, "trace": trace, "key_prefix": prefix}
