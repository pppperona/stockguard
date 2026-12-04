"""Reproducible A/B/C experiment: 4 sequences x 3 schedules x 3 modes = 36 runs,
plus the control runs from the BusinessTech brief (pp. 16-17).

Usage (from the repository root):
    python experiments/run_experiments.py                    # A, B; C only if STOCKGUARD_BASE_URL is set
    STOCKGUARD_BASE_URL=http://127.0.0.1:8000 python experiments/run_experiments.py
    python experiments/run_experiments.py --modes B,C --sequences SEQ1 --schedules SIG   # repeat one failure
    python experiments/run_experiments.py --products my_stock.json --sequences-file my_sequences.json

Inputs live outside the code: data/products.json and experiments/inputs/sequences.json.
Mode C is never simulated: if the real backend is unreachable its runs are
recorded as "not_run" with the reason, and no numbers are produced for them.
Exit code: 0 if every executed C run and C control is correct, 1 otherwise.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import platform
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--modes", default="A,B,C")
    ap.add_argument("--sequences", default=None, help="e.g. SEQ1,SEQ4 (default: all)")
    ap.add_argument("--schedules", default="XY,YX,SIG")
    ap.add_argument("--products", default=None, help="stock file (default data/products.json)")
    ap.add_argument("--sequences-file", default=None, help="default experiments/inputs/sequences.json")
    ap.add_argument("--pause", type=float, default=0.05, help="mode B pause after the read, seconds")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--no-controls", action="store_true")
    ap.add_argument("--base-url", default=os.environ.get("STOCKGUARD_BASE_URL"))
    ap.add_argument("--out", default=None, help="output dir (default experiments/results/<UTC timestamp>)")
    a = ap.parse_args(argv)

    if a.products:
        os.environ["STOCKGUARD_PRODUCTS_FILE"] = str(Path(a.products).resolve())
    from stockguard_lab.backends import BackendUnavailable, load_products, make_backend, products_file
    from stockguard_lab.controls import applicable, run_controls
    from stockguard_lab.harness import run_one
    from stockguard_lab.report import write_reports
    from stockguard_lab.scenarios import DEFAULT_SEQUENCES_FILE, SCHEDULES, load_sequences

    seq_file = Path(a.sequences_file).resolve() if a.sequences_file else DEFAULT_SEQUENCES_FILE
    all_seqs = load_sequences(seq_file)
    wanted = a.sequences.split(",") if a.sequences else [s.seq_id for s in all_seqs]
    seqs = [s for s in all_seqs if s.seq_id in wanted]
    modes = [m.strip().upper() for m in a.modes.split(",") if m.strip()]
    schedules = [s for s in SCHEDULES if s in a.schedules.split(",")]
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = Path(a.out) if a.out else Path(__file__).resolve().parent / "results" / stamp

    backends, unavailable = {}, {}
    for m in modes:
        try:
            backends[m] = make_backend(m, pause=a.pause, base_url=a.base_url)
        except BackendUnavailable as e:
            unavailable[m] = str(e)

    runs = []
    for rep in range(1, a.repeat + 1):
        for seq in seqs:
            for sch in schedules:
                for m in modes:
                    if m in unavailable:
                        runs.append({"mode": m, "sequence": seq.seq_id, "schedule": sch, "repeat": rep,
                                     "status": "not_run", "reason": unavailable[m]})
                        continue
                    try:
                        r = run_one(backends[m], seq, sch)
                    except BackendUnavailable as e:
                        r = {"mode": m, "sequence": seq.seq_id, "schedule": sch, "status": "error", "reason": str(e)}
                    r["repeat"] = rep
                    runs.append(r)
                    flag = r["status"] if r["status"] != "ok" else ("correct" if r["correct"] else "INCORRECT")
                    print(f"[{rep}] {seq.seq_id} {sch:<3} {m}: {flag}", flush=True)

    controls = []
    if not a.no_controls and applicable():
        for m in modes:
            if m in backends:
                for c in run_controls(backends[m]):
                    controls.append(c)
                    print(f"control {m} {c['control']}: {'ok' if c['passed'] else 'FAILED'}", flush=True)

    meta = {"timestamp_utc": stamp, "python": platform.python_version(), "platform": platform.platform(),
            "modes": ",".join(modes), "products_file": str(products_file()), "sequences_file": str(seq_file),
            "mode_B_pause_s": a.pause, "repeat": a.repeat,
            "mode_C_target": a.base_url or "не задан (STOCKGUARD_BASE_URL)",
            "mode_C_unavailable_reason": unavailable.get("C", "—"),
            "controls": "выполнены" if controls else ("пропущены: склад изменён" if not applicable() else "пропущены")}
    out.mkdir(parents=True, exist_ok=True)
    (out / "inputs.json").write_text(json.dumps({
        "meta": meta, "products": load_products(), "schedules": SCHEDULES,
        "sequences": [s.to_dict() for s in seqs]}, ensure_ascii=False, indent=2), encoding="utf-8")
    write_reports(out, runs, meta, modes, seqs, controls)
    print(f"\nreports: {out}")
    c_bad = [r for r in runs if r["mode"] == "C" and r["status"] == "ok" and not r["correct"]]
    c_bad += [c for c in controls if c["mode"] == "C" and not c["passed"]]
    return 1 if c_bad else 0


if __name__ == "__main__":
    sys.exit(main())
