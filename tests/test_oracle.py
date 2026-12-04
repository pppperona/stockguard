"""Unit tests of the independent oracle against docs/api-contract.md."""
from stockguard_lab.oracle import CANCELLED, ISSUED, PARTIALLY_ISSUED, RESERVED, Oracle


def items(**kw):
    return [{"sku": k, "quantity": v} for k, v in kw.items()]


def test_initial_stock_from_products_json(products):
    o = Oracle(products)
    assert o.products() == {"N1": {"physical": 5, "reserved": 0, "available": 5},
                            "P1": {"physical": 3, "reserved": 0, "available": 3},
                            "F1": {"physical": 2, "reserved": 0, "available": 2}}


def test_create_reserves_and_computes_total(products):
    o = Oracle(products)
    r = o.create_order(items(N1=2, P1=1), "k1")
    assert r.status == 201 and r.body["status"] == RESERVED and r.body["total"] == 2 * 1200 + 800
    assert o.products()["N1"] == {"physical": 5, "reserved": 2, "available": 3}


def test_duplicate_skus_are_aggregated(products):
    o = Oracle(products)
    r = o.create_order([{"sku": "P1", "quantity": 2}, {"sku": "P1", "quantity": 2}], "k1")
    assert r.status == 409
    assert r.body["deficits"] == [{"sku": "P1", "requested": 4, "available": 3, "shortage": 1}]
    r = o.create_order([{"sku": "P1", "quantity": 1}, {"sku": "P1", "quantity": 2}], "k2")
    assert r.status == 201 and r.body["items"] == [
        {"sku": "P1", "quantity": 3, "issued": 0, "reserved": 3, "unit_price": 800}]


def test_failed_multi_sku_order_mutates_nothing(products):
    o = Oracle(products)
    o.create_order(items(N1=4), "k1")
    before = o.products()
    r = o.create_order(items(P1=2, N1=2), "k2")
    assert r.status == 409 and [d["sku"] for d in r.body["deficits"]] == ["N1"]
    assert o.products() == before and len(o.list_orders()) == 1


def test_invalid_input_is_422(products):
    o = Oracle(products)
    for bad in ([], items(N1=0), items(N1=-1), [{"sku": "N1", "quantity": 1.5}], [{"sku": "N1"}]):
        assert o.create_order(bad, f"k-{bad!r}").status == 422
    assert o.create_order(items(N1=1), None).status == 422  # Idempotency-Key required


def test_idempotent_replay_and_conflict(products):
    o = Oracle(products)
    first = o.create_order(items(N1=2), "K")
    again = o.create_order(items(N1=2), "K")
    assert again.status == 201 and again.body == first.body
    assert o.products()["N1"]["reserved"] == 2 and len(o.list_orders()) == 1
    assert o.create_order(items(N1=3), "K").status == 409
    assert o.issue(first.body["id"], items(N1=1), "K").status == 409  # same key, other operation


def test_failed_request_key_is_not_persisted(products):
    o = Oracle(products)
    assert o.create_order(items(F1=3), "K").status == 409
    assert o.create_order(items(F1=3), "K").status == 409  # re-evaluated, not replayed as success


def test_partial_issue_then_full_issue(products):
    o = Oracle(products)
    oid = o.create_order(items(N1=3, P1=2), "k1").body["id"]
    r = o.issue(oid, items(N1=1), "k2")
    assert r.status == 200 and r.body["status"] == PARTIALLY_ISSUED
    assert o.products()["N1"] == {"physical": 4, "reserved": 2, "available": 2}
    assert o.issue(oid, items(N1=3), "k3").status == 409  # more than remaining reserve
    assert o.products()["N1"] == {"physical": 4, "reserved": 2, "available": 2}
    r = o.issue(oid, items(N1=2, P1=2), "k4")
    assert r.body["status"] == ISSUED
    assert o.issue(oid, items(N1=1), "k5").status == 409


def test_issue_replay_does_not_double_deduct(products):
    o = Oracle(products)
    oid = o.create_order(items(N1=3), "k1").body["id"]
    a = o.issue(oid, items(N1=1), "k2")
    b = o.issue(oid, items(N1=1), "k2")
    assert a.body == b.body and o.products()["N1"]["physical"] == 4


def test_cancel_releases_only_remaining_reserve(products):
    o = Oracle(products)
    oid = o.create_order(items(N1=3), "k1").body["id"]
    o.issue(oid, items(N1=1), "k2")
    r = o.cancel(oid, "k3")
    assert r.status == 200 and r.body["status"] == CANCELLED
    assert r.body["items"][0]["issued"] == 1 and r.body["items"][0]["reserved"] == 0
    assert o.products()["N1"] == {"physical": 4, "reserved": 0, "available": 4}
    assert o.cancel(oid, "k4").status == 409
    assert o.issue(oid, items(N1=1), "k5").status == 409


def test_cancel_fully_issued_is_conflict(products):
    o = Oracle(products)
    oid = o.create_order(items(F1=1), "k1").body["id"]
    o.issue(oid, items(F1=1), "k2")
    assert o.cancel(oid, "k3").status == 409


def test_brief_control_race_both_orders(products):
    """p.17: X=4×N1+1×P1, Y=3×N1+1×F1; exactly one succeeds; literal available values."""
    for first, avail in (("X", {"N1": 1, "P1": 2, "F1": 2}), ("Y", {"N1": 2, "P1": 3, "F1": 1})):
        o = Oracle(products)
        req = {"X": items(N1=4, P1=1), "Y": items(N1=3, F1=1)}
        second = "Y" if first == "X" else "X"
        assert o.create_order(req[first], first).status == 201
        assert o.create_order(req[second], second).status == 409
        assert {s: v["available"] for s, v in o.products().items()} == avail
        assert {s: v["physical"] for s, v in o.products().items()} == {"N1": 5, "P1": 3, "F1": 2}


def test_history_deltas_sum_to_state(products):
    o = Oracle(products)
    oid = o.create_order(items(N1=3, P1=1), "k1").body["id"]
    o.issue(oid, items(N1=1), "k2")
    o.cancel(oid, "k3")
    total = {}
    for h in o.history:
        for it in h["items"]:
            p, r = total.get(it["sku"], (0, 0))
            total[it["sku"]] = (p + it["physical_delta"], r + it["reserved_delta"])
    assert total == {"N1": (-1, 0), "P1": (0, 0)}
    assert [h["operation"] for h in o.history] == ["reserve", "issue", "cancel"]
