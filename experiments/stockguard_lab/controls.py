"""Control runs copied from the BusinessTech brief (pp. 16-17) with their literal
expected values. They are valid for the original data/products.json
(N1=5, P1=3, F1=2) and are skipped when the input stock was changed.

Each control returns a list of checks {name, passed, detail}; it never raises,
so the same code is used by the experiment report and by pytest.
"""
from __future__ import annotations

import threading
import uuid

from .backends import load_products

ORIGINAL_STOCK = {"N1": 5, "P1": 3, "F1": 2}


def applicable() -> bool:
    return {p["sku"]: p["physical"] for p in load_products()} == ORIGINAL_STOCK


def _items(**kw):
    return [{"sku": k, "quantity": v} for k, v in kw.items()]


class _Checks:
    def __init__(self, backend):
        self.b = backend
        self.out: list[dict] = []
        self.prefix = f"ctl-{backend.name}-{uuid.uuid4().hex[:8]}"

    def key(self, name):
        return f"{self.prefix}-{name}"

    def check(self, name, cond, detail=""):
        self.out.append({"name": name, "passed": bool(cond), "detail": detail})
        return cond

    def avail(self):
        return {s: v["physical"] - v["reserved"] for s, v in self.b.products().items()}

    def phys(self):
        return {s: v["physical"] for s, v in self.b.products().items()}

    def reserved(self):
        return {s: v["reserved"] for s, v in self.b.products().items()}

    def order(self, oid):
        return next((o for o in self.b.list_orders() if o.get("id") == oid), None)

    def history_explains(self, label):
        h = self.b.history()
        if h is None:
            return self.check(f"{label}: история объясняет остатки", False, "история не ведётся")
        init = {s: (q, 0) for s, q in ORIGINAL_STOCK.items()}
        delta = {s: [0, 0] for s in init}
        for e in h:
            for it in e.get("items", []):
                delta[it["sku"]][0] += it["physical_delta"]
                delta[it["sku"]][1] += it["reserved_delta"]
        now = self.b.products()
        ok = all((init[s][0] + delta[s][0], init[s][1] + delta[s][1]) == (now[s]["physical"], now[s]["reserved"])
                 for s in init)
        return self.check(f"{label}: история объясняет остатки", ok, f"дельты {delta}")


def prototype_run_1(backend) -> list[dict]:
    """p.16 rows 1-3: X 3×N1+2×P1; Y 1×F1+2×P1 while X active; cancel X, confirm Y, issue Y twice."""
    c = _Checks(backend)
    backend.reset()
    x = backend.create_order(_items(N1=3, P1=2), c.key("x"))
    c.check("X подтверждён", x.status == 201, f"HTTP {x.status}")
    c.check("сумма X = 5 200 тг", x.ok and x.body.get("total") == 5200, str(x.body.get("total") if x.ok else x.body))
    c.check("после X доступно N1=2, P1=1", c.avail()["N1"] == 2 and c.avail()["P1"] == 1, str(c.avail()))
    c.check("физический остаток прежний", c.phys() == ORIGINAL_STOCK, str(c.phys()))
    y = backend.create_order(_items(F1=1, P1=2), c.key("y1"))
    d = (y.body or {}).get("deficits") if isinstance(y.body, dict) else None
    c.check("Y отклонён: не хватает 1 × P1", y.status == 409 and d is not None and
            [(e.get("sku"), e.get("shortage")) for e in d] == [("P1", 1)], f"HTTP {y.status} {y.body}")
    c.check("у F1 доступны обе единицы", c.avail()["F1"] == 2, str(c.avail()))
    if x.ok:
        r = backend.cancel(x.body["id"], c.key("xc"))
        c.check("отмена X", r.status == 200, f"HTTP {r.status}")
    c.check("после отмены X доступны исходные количества", c.avail() == ORIGINAL_STOCK, str(c.avail()))
    y = backend.create_order(_items(F1=1, P1=2), c.key("y2"))
    c.check("Y подтверждён", y.status == 201, f"HTTP {y.status}")
    if y.ok:
        k = c.key("yi")
        r1 = backend.issue(y.body["id"], _items(F1=1, P1=2), k)
        r2 = backend.issue(y.body["id"], _items(F1=1, P1=2), k)  # second click, same operation
        c.check("выдача Y", r1.status == 200, f"HTTP {r1.status}")
        c.check("второе нажатие ничего не меняет", r2.status == 200 and c.phys() == {"N1": 5, "P1": 1, "F1": 1},
                f"HTTP {r2.status}")
    c.check("на складе N1=5, P1=1, F1=1", c.phys() == {"N1": 5, "P1": 1, "F1": 1}, str(c.phys()))
    c.check("резервы нулевые", all(v == 0 for v in c.reserved().values()), str(c.reserved()))
    return c.out


def prototype_run_e1(backend) -> list[dict]:
    """p.16 row 4: X 3×N1+2×P1; E1 issues 1×N1+1×P1; repeat E1; cancel the rest."""
    c = _Checks(backend)
    backend.reset()
    x = backend.create_order(_items(N1=3, P1=2), c.key("x"))
    if not c.check("X подтверждён", x.status == 201, f"HTTP {x.status}"):
        return c.out
    oid = x.body["id"]
    k = c.key("e1")

    def after_e1(label):
        o = c.order(oid) or {}
        res = {l["sku"]: l["reserved"] for l in o.get("items", [])}
        c.check(f"{label}: на складе N1=4, P1=2", c.phys()["N1"] == 4 and c.phys()["P1"] == 2, str(c.phys()))
        c.check(f"{label}: в резерве X N1=2, P1=1", res == {"N1": 2, "P1": 1}, str(res))

    r = backend.issue(oid, _items(N1=1, P1=1), k)
    c.check("E1 выполнена", r.status == 200, f"HTTP {r.status}")
    after_e1("после E1")
    r = backend.issue(oid, _items(N1=1, P1=1), k)
    c.check("повтор E1 возвращает исходный ответ (200)", r.status == 200, f"HTTP {r.status}")
    after_e1("после повтора E1")
    r = backend.cancel(oid, c.key("xc"))
    c.check("отмена остатка", r.status == 200, f"HTTP {r.status}")
    c.check("после отмены резерв нулевой", all(v == 0 for v in c.reserved().values()), str(c.reserved()))
    c.check("доступны 4 × N1, 2 × P1, 2 × F1", c.avail() == {"N1": 4, "P1": 2, "F1": 2}, str(c.avail()))
    c.history_explains("после отмены")
    return c.out


def control_race(backend, first: str) -> list[dict]:
    """p.17: X 4×N1+1×P1 vs Y 3×N1+1×F1, run in the given order; exactly one succeeds."""
    c = _Checks(backend)
    backend.reset()
    reqs = {"X": _items(N1=4, P1=1), "Y": _items(N1=3, F1=1)}
    order = [first, "Y" if first == "X" else "X"]
    res = {n: backend.create_order(reqs[n], c.key(n)) for n in order}
    c.check("успешен ровно один заказ", sum(r.status == 201 for r in res.values()) == 1,
            {n: r.status for n, r in res.items()})
    c.check(f"успешен первый ({first})", res[first].status == 201, f"HTTP {res[first].status}")
    exp = {"N1": 1, "P1": 2, "F1": 2} if first == "X" else {"N1": 2, "P1": 3, "F1": 1}
    c.check(f"доступно {exp}", c.avail() == exp, str(c.avail()))
    c.check("физические остатки прежние", c.phys() == ORIGINAL_STOCK, str(c.phys()))
    loser = order[1]
    c.check(f"отклонённый {loser} не оставил резерва", len(backend.list_orders()) == 1, f"заказов {len(backend.list_orders())}")
    return c.out


def control_race_signal(backend) -> list[dict]:
    """p.17: same race, both requests released by a common start signal."""
    c = _Checks(backend)
    backend.reset()
    reqs = {"X": _items(N1=4, P1=1), "Y": _items(N1=3, F1=1)}
    res = {}
    barrier = threading.Barrier(2)

    def go(n):
        threading.current_thread().name = f"session-{n}"
        barrier.wait(timeout=60)
        res[n] = backend.create_order(reqs[n], c.key(n))

    ts = [threading.Thread(target=go, args=(n,)) for n in reqs]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    c.check("успешен ровно один заказ", sum(r.status == 201 for r in res.values()) == 1,
            {n: r.status for n, r in res.items()})
    ok = [{"N1": 1, "P1": 2, "F1": 2}, {"N1": 2, "P1": 3, "F1": 1}]
    c.check("доступно как при одном из порядков", c.avail() in ok, str(c.avail()))
    c.check("физические остатки прежние", c.phys() == ORIGINAL_STOCK, str(c.phys()))
    return c.out


def control_lost_response(backend) -> list[dict]:
    """p.17: lost confirmation - retry with the same key; changed body with the same key -> conflict."""
    c = _Checks(backend)
    backend.reset()
    k = c.key("x")
    a = backend.create_order(_items(N1=4, P1=1), k)
    before = backend.products()
    b = backend.create_order(_items(N1=4, P1=1), k)
    c.check("первый запрос успешен", a.status == 201, f"HTTP {a.status}")
    c.check("повтор возвращает прежний ID", b.status == 201 and a.ok and b.body.get("id") == a.body.get("id"),
            f"HTTP {b.status} id {(b.body or {}).get('id') if isinstance(b.body, dict) else b.body}")
    c.check("склад не изменился", backend.products() == before, str(backend.products()))
    d = backend.create_order(_items(N1=1), k)
    c.check("другой состав с тем же ключом -> конфликт 409", d.status == 409, f"HTTP {d.status}")
    reserved = c.reserved()
    active = {s: 0 for s in reserved}
    for o in backend.list_orders():
        for l in o.get("items", []):
            active[l["sku"]] += l["reserved"]
    c.check("резерв каждого SKU = сумма активных резервов заказов", active == reserved, f"{reserved} vs {active}")
    return c.out


CONTROLS = {
    "CTL-1 Контрольный прогон X/Y (с. 16)": prototype_run_1,
    "CTL-2 Частичная выдача E1 и отмена (с. 16)": prototype_run_e1,
    "CTL-3 Гонка, первым X (с. 17)": lambda b: control_race(b, "X"),
    "CTL-4 Гонка, первым Y (с. 17)": lambda b: control_race(b, "Y"),
    "CTL-5 Гонка по общему сигналу (с. 17)": control_race_signal,
    "CTL-6 Потерянное подтверждение (с. 17)": control_lost_response,
}


def run_controls(backend) -> list[dict]:
    out = []
    for name, fn in CONTROLS.items():
        try:
            checks = fn(backend)
        except Exception as e:  # report, never hide
            checks = [{"name": "исключение", "passed": False, "detail": repr(e)}]
        out.append({"mode": backend.name, "control": name, "passed": all(x["passed"] for x in checks),
                    "checks": checks})
    return out
