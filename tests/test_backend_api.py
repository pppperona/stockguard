"""Integration tests of the REAL StockGuard backend (mode C) via HTTP.

Skipped unless STOCKGUARD_BASE_URL is set. Expectations come from
docs/api-contract.md and the independent oracle, not from backend code.
"""
from __future__ import annotations

import threading

import pytest

from stockguard_lab.controls import CONTROLS, run_controls
from stockguard_lab.controls import applicable as controls_applicable
from stockguard_lab.harness import run_one
from stockguard_lab.scenarios import SCHEDULES, SEQUENCES

pytestmark = pytest.mark.backend


def items(**kw):
    return [{"sku": k, "quantity": v} for k, v in kw.items()]


def stock(api):
    return {s: (v["physical"], v["reserved"]) for s, v in api.products().items()}


def concurrently(fns, timeout=60):
    """Start all callables at the same instant (barrier); each uses its own HTTP connection."""
    barrier = threading.Barrier(len(fns))
    out = [None] * len(fns)

    def run(i, fn):
        barrier.wait(timeout=timeout)
        out[i] = fn()

    ts = [threading.Thread(target=run, args=(i, f)) for i, f in enumerate(fns)]
    for t in ts:
        t.start()
    for t in ts:
        t.join(timeout)
    assert not any(t.is_alive() for t in ts), "requests did not finish (possible deadlock)"
    return out


def assert_invariants(api):
    for sku, v in api.products().items():
        assert 0 <= v["reserved"] <= v["physical"], (sku, v)
        assert v["available"] == v["physical"] - v["reserved"], (sku, v)


# ------------------------------------------------------------------ basics
def test_reset_restores_products_json(api, products):
    got = {p["sku"]: p for p in api._call("GET", "/products").body}
    for p in products:
        g = got[p["sku"]]
        assert (g["name"], g["physical"], g["reserved"], g["available"], g["price"]) == \
               (p["name"], p["physical"], 0, p["physical"], p["price"])


def test_create_order_reserves_stock(api, key):
    r = api.create_order(items(N1=2, P1=1), key())
    assert r.status == 201, r.body
    assert r.body["status"] == "reserved" and r.body["total"] == 2 * 1200 + 800
    assert stock(api) == {"N1": (5, 2), "P1": (3, 1), "F1": (2, 0)}
    g = api.get_order(r.body["id"])
    assert g.status == 200 and g.body["id"] == r.body["id"]


def test_duplicate_skus_are_aggregated(api, key):
    r = api.create_order([{"sku": "P1", "quantity": 2}, {"sku": "P1", "quantity": 2}], key())
    assert r.status == 409
    assert r.body["deficits"] == [{"sku": "P1", "requested": 4, "available": 3, "shortage": 1}]
    r = api.create_order([{"sku": "P1", "quantity": 1}, {"sku": "P1", "quantity": 2}], key())
    assert r.status == 201
    assert [(l["sku"], l["quantity"]) for l in r.body["items"]] == [("P1", 3)]


@pytest.mark.parametrize("bad", [items(N1=0), items(N1=-1), [], [{"sku": "N1", "quantity": "2"}]],
                         ids=["zero", "negative", "empty", "string"])
def test_invalid_input_is_422_without_mutation(api, key, bad):
    before = stock(api)
    assert api.create_order(bad, key()).status == 422
    assert stock(api) == before and api.list_orders() == []


def test_missing_idempotency_key_is_rejected(api):
    r = api._call("POST", "/orders", {"items": items(N1=1)}, key=None)
    assert 400 <= r.status < 500 and r.status != 409, (r.status, r.body)
    assert stock(api)["N1"] == (5, 0)


# ------------------------------------------------------------------ atomicity
def test_failed_multi_sku_order_has_no_partial_effect(api, key):
    assert api.create_order(items(N1=4), key()).status == 201
    before, orders_before = stock(api), len(api.list_orders())
    r = api.create_order([{"sku": "P1", "quantity": 2}, {"sku": "N1", "quantity": 2}], key())
    assert r.status == 409
    assert r.body["deficits"] == [{"sku": "N1", "requested": 2, "available": 1, "shortage": 1}]
    assert stock(api) == before and len(api.list_orders()) == orders_before


# ------------------------------------------------------------------ concurrency
@pytest.mark.parametrize("clients,qty,winners", [(8, 1, 2), (6, 2, 1)])
def test_concurrent_requests_never_oversell(api, key, clients, qty, winners):
    res = concurrently([lambda k=key(): api.create_order(items(F1=qty), k) for _ in range(clients)])
    codes = sorted(r.status for r in res)
    assert codes.count(201) == winners and codes.count(409) == clients - winners, codes
    assert all(r.body["deficits"][0]["sku"] == "F1" for r in res if r.status == 409)
    assert stock(api)["F1"] == (2, 2)
    assert_invariants(api)


def test_opposite_sku_order_does_not_deadlock(api, key):
    a = [{"sku": "N1", "quantity": 1}, {"sku": "P1", "quantity": 1}]
    b = [{"sku": "P1", "quantity": 1}, {"sku": "N1", "quantity": 1}]
    res = concurrently([lambda k=key(), it=(a if i % 2 else b): api.create_order(it, k) for i in range(6)])
    ok = sum(r.status == 201 for r in res)
    assert ok == 3 and all(r.status in (201, 409) for r in res)  # P1 has 3 units
    assert stock(api) == {"N1": (5, 3), "P1": (3, 3), "F1": (2, 0)}


# ------------------------------------------------------------------ idempotency
def test_sequential_retry_returns_original_response(api, key):
    k = key()
    a = api.create_order(items(N1=2), k)
    b = api.create_order(items(N1=2), k)
    assert a.status == b.status == 201 and a.body == b.body
    assert stock(api)["N1"] == (5, 2) and len(api.list_orders()) == 1


def test_concurrent_retries_with_same_key_apply_once(api, key):
    k = key()
    res = concurrently([lambda: api.create_order(items(N1=2), k) for _ in range(6)])
    ids = {r.body["id"] for r in res if r.status == 201}
    assert len(ids) == 1, [(r.status, r.body) for r in res]
    assert all(r.status in (201, 409) for r in res)
    assert stock(api)["N1"] == (5, 2) and len(api.list_orders()) == 1


def test_same_key_changed_payload_is_409(api, key):
    k = key()
    assert api.create_order(items(N1=1), k).status == 201
    assert api.create_order(items(N1=2), k).status == 409
    assert stock(api)["N1"] == (5, 1)


def test_same_key_other_operation_is_409(api, key):
    k = key()
    oid = api.create_order(items(N1=2), k).body["id"]
    assert api.issue(oid, items(N1=1), k).status == 409
    assert stock(api)["N1"] == (5, 2)


def test_issue_retry_does_not_double_deduct(api, key):
    oid = api.create_order(items(N1=3), key()).body["id"]
    k = key()
    a = api.issue(oid, items(N1=1), k)
    b = api.issue(oid, items(N1=1), k)
    assert a.status == b.status == 200 and a.body == b.body
    assert stock(api)["N1"] == (4, 2)


# ------------------------------------------------------------------ partial issue / cancel
def test_partial_then_full_issue(api, key):
    oid = api.create_order(items(N1=3, P1=2), key()).body["id"]
    r = api.issue(oid, items(N1=1), key())
    assert r.status == 200 and r.body["status"] == "partially_issued"
    line = {l["sku"]: l for l in r.body["items"]}["N1"]
    assert (line["issued"], line["reserved"]) == (1, 2)
    assert stock(api) == {"N1": (4, 2), "P1": (3, 2), "F1": (2, 0)}
    r = api.issue(oid, items(N1=2, P1=2), key())
    assert r.status == 200 and r.body["status"] == "issued"
    assert stock(api) == {"N1": (2, 0), "P1": (1, 0), "F1": (2, 0)}


def test_over_issue_is_rejected_without_mutation(api, key):
    oid = api.create_order(items(N1=2, P1=1), key()).body["id"]
    before = stock(api)
    r = api.issue(oid, items(N1=1, P1=2), key())  # N1 is fine, P1 exceeds -> whole request rejected
    assert r.status == 409
    assert stock(api) == before
    assert all(l["issued"] == 0 for l in api.get_order(oid).body["items"])


def test_cancel_releases_only_remaining_reserve(api, key):
    oid = api.create_order(items(N1=3), key()).body["id"]
    api.issue(oid, items(N1=1), key())
    r = api.cancel(oid, key())
    assert r.status == 200 and r.body["status"] == "cancelled"
    assert (r.body["items"][0]["issued"], r.body["items"][0]["reserved"]) == (1, 0)
    assert stock(api)["N1"] == (4, 0)


def test_no_operations_after_cancel(api, key):
    oid = api.create_order(items(N1=2), key()).body["id"]
    assert api.cancel(oid, key()).status == 200
    assert api.issue(oid, items(N1=1), key()).status == 409
    assert api.cancel(oid, key()).status == 409
    assert stock(api)["N1"] == (5, 0)


def test_cancel_of_fully_issued_order_is_409(api, key):
    oid = api.create_order(items(F1=1), key()).body["id"]
    assert api.issue(oid, items(F1=1), key()).status == 200
    assert api.cancel(oid, key()).status == 409
    assert stock(api)["F1"] == (1, 0)


def test_concurrent_issue_and_cancel_exactly_one_wins(api, key):
    oid = api.create_order(items(N1=3, P1=2), key()).body["id"]
    api.issue(oid, items(N1=1), key())
    ki, kc = key(), key()
    res = concurrently([lambda: api.issue(oid, items(N1=2, P1=2), ki), lambda: api.cancel(oid, kc)])
    assert sorted(r.status for r in res) == [200, 409], [(r.status, r.body) for r in res]
    assert_invariants(api)
    final = api.get_order(oid).body
    if res[0].status == 200:
        assert final["status"] == "issued" and stock(api) == {"N1": (2, 0), "P1": (1, 0), "F1": (2, 0)}
    else:
        assert final["status"] == "cancelled" and stock(api) == {"N1": (4, 0), "P1": (3, 0), "F1": (2, 0)}


# ------------------------------------------------------------------ history
def test_history_deltas_match_stock(api, key, products):
    oid = api.create_order(items(N1=3, P1=1), key()).body["id"]
    api.issue(oid, items(N1=1), key())
    api.cancel(oid, key())
    hist = [h for h in api.history() if h["order_id"] == oid]
    assert len(hist) >= 3
    total = {}
    for h in hist:
        for it in h["items"]:
            p, r = total.get(it["sku"], (0, 0))
            total[it["sku"]] = (p + it["physical_delta"], r + it["reserved_delta"])
    assert {s: v for s, v in total.items() if v != (0, 0)} == {"N1": (-1, 0)}


# ------------------------------------------------------------------ control runs from the brief
@pytest.mark.parametrize("name", list(CONTROLS))
def test_brief_control_run(_api_session, name):
    if not controls_applicable():
        pytest.skip("stock differs from the original brief table")
    res = next(c for c in run_controls(_api_session) if c["control"] == name)
    assert res["passed"], [x for x in res["checks"] if not x["passed"]]


# ------------------------------------------------------------------ experiment grid, mode C
@pytest.mark.parametrize("seq,schedule", [(s, sch) for s in SEQUENCES for sch in SCHEDULES],
                         ids=[f"{s.seq_id}-{sch}" for s in SEQUENCES for sch in SCHEDULES])
def test_experiment_mode_c(_api_session, seq, schedule):
    r = run_one(_api_session, seq, schedule)
    assert r["correct"], {"mismatches": r["mismatches"], "violations": r["metrics"]["invariant_violations"],
                          "duplicates": r["metrics"]["duplicate_effects"]}
