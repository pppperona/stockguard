"""Render tables (Markdown + CSV) and failure traces from run records."""
from __future__ import annotations

import csv
import json
import statistics
from pathlib import Path

from .scenarios import SCHEDULES

CSV_FIELDS = ["sequence", "schedule", "mode", "repeat", "status", "correct", "expected_result", "actual_result",
              "mismatches", "oversold_units", "duplicate_effects", "duplicate_issues", "duplicate_units",
              "negative_reserved_units", "reported_shortage_units", "invariant_violations", "history_consistent",
              "requests", "status_codes", "wall_ms", "latency_p50_ms", "latency_p95_ms", "latency_max_ms",
              "serializations_checked", "reason"]


def _row(r: dict) -> dict:
    m = r.get("metrics") or {}
    return {
        "sequence": r["sequence"], "schedule": r["schedule"], "mode": r["mode"], "repeat": r.get("repeat", 1),
        "status": r["status"], "correct": r.get("correct"),
        "expected_result": r.get("expected_summary", ""), "actual_result": r.get("actual_summary", ""),
        "mismatches": len(r.get("mismatches") or []),
        **{k: m.get(k) for k in ("oversold_units", "duplicate_effects", "duplicate_issues", "duplicate_units",
                                 "negative_reserved_units", "reported_shortage_units", "history_consistent",
                                 "requests", "wall_ms", "latency_p50_ms", "latency_p95_ms", "latency_max_ms")},
        "invariant_violations": len(m.get("invariant_violations") or []),
        "status_codes": json.dumps(m.get("status_codes"), sort_keys=True) if m else None,
        "serializations_checked": r.get("serializations_checked"),
        "reason": r.get("reason", ""),
    }


def _cell(runs: list[dict]) -> str:
    if not runs:
        return "—"
    if all(r["status"] != "ok" for r in runs):
        return "не запускалось" if runs[0]["status"] == "not_run" else f"ошибка: {runs[0].get('reason', '')[:60]}"
    ok = [r for r in runs if r["status"] == "ok"]
    good = sum(1 for r in ok if r["correct"])
    tail = []
    over = max(r["metrics"]["oversold_units"] for r in ok)
    neg = max(r["metrics"]["negative_reserved_units"] for r in ok)
    dup = sum(r["metrics"]["duplicate_effects"] for r in ok)
    if over:
        tail.append(f"дефицит {over}")
    if neg:
        tail.append(f"резерв<0 на {neg}")
    if dup:
        tail.append(f"повторов {dup}")
    mark = "✅" if good == len(ok) else "❌"
    res = f"{mark} {good}/{len(ok)}" if len(ok) > 1 else ("✅ верно" if good else "❌ неверно")
    return res + (f" ({', '.join(tail)})" if tail else "")


def write_reports(out: Path, runs: list[dict], meta: dict, modes: list[str], sequences, controls: list[dict]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    with (out / "runs.jsonl").open("w", encoding="utf-8") as f:
        for r in runs:
            f.write(json.dumps(r, ensure_ascii=False, default=list) + "\n")
    with (out / "summary.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        w.writeheader()
        for r in runs:
            w.writerow(_row(r))
    (out / "controls.json").write_text(json.dumps(controls, ensure_ascii=False, indent=2, default=str),
                                       encoding="utf-8")

    L = ["# Результаты эксперимента A/B/C", ""]
    L += [f"- {k}: `{v}`" for k, v in meta.items()]
    L += ["", "A — проверка по физическому остатку; B — проверка доступного остатка, пауза после чтения и "
          "отдельная запись; C — целостная запись заказа с защитой от повторов (настоящий backend).", "",
          "## Итог по режимам", "",
          "| Режим | Корректных прогонов | Максимальный дефицит, ед. | Повторных списаний (эффектов под одним ключом) | "
          "Из них повторных выдач | Резерв<0, ед. (макс.) | Нарушений инвариантов | "
          "Медиана времени прогона, мс | Медиана p95 запроса, мс |",
          "|---|---|---|---|---|---|---|---|---|"]
    for m in modes:
        rs = [r for r in runs if r["mode"] == m]
        ok = [r for r in rs if r["status"] == "ok"]
        if not ok:
            L.append(f"| {m} | не запускалось (0 из {len(rs)}) | — | — | — | — | — | — | — |")
            continue
        L.append("| {} | {} из {} | {} | {} | {} | {} | {} | {:.1f} | {:.2f} |".format(
            m, sum(r["correct"] for r in ok), len(rs),
            max(r["metrics"]["oversold_units"] for r in ok),
            sum(r["metrics"]["duplicate_effects"] for r in ok),
            sum(r["metrics"]["duplicate_issues"] for r in ok),
            max(r["metrics"]["negative_reserved_units"] for r in ok),
            sum(len(r["metrics"]["invariant_violations"]) for r in ok),
            statistics.median(r["metrics"]["wall_ms"] for r in ok),
            statistics.median(r["metrics"]["latency_p95_ms"] or 0 for r in ok)))

    L += ["", "## Матрица: 4 последовательности × 3 расписания × режимы", "",
          "| Последовательность | Расписание | " + " | ".join(modes) + " |",
          "|---|---|" + "---|" * len(modes)]
    for seq in sequences:
        for sch, sch_title in SCHEDULES.items():
            cells = [_cell([r for r in runs if r["mode"] == m and r["sequence"] == seq.seq_id
                            and r["schedule"] == sch]) for m in modes]
            L.append(f"| {seq.seq_id} {seq.title} | {sch}: {sch_title} | " + " | ".join(cells) + " |")

    L += ["", "## Строки результата (сценарий, режим, ожидаемый и фактический итог)", "",
          "Итог: склад `SKU=физический/резерв` | HTTP-ответ каждой команды сеанса (X1, X2, …, Y1, …). "
          "Ожидаемый — ближайший допустимый последовательный порядок эталона.", "",
          "| Сценарий | Режим | Ожидаемый итог | Фактический итог | Верно | Дефицит | Повторы | Время, мс |",
          "|---|---|---|---|---|---|---|---|"]
    for r in runs:
        if r["status"] != "ok":
            L.append(f"| {r['sequence']}-{r['schedule']} | {r['mode']} | — | не запускалось | — | — | — | — |")
            continue
        m = r["metrics"]
        L.append(f"| {r['sequence']}-{r['schedule']} | {r['mode']} | `{r['expected_summary']}` | "
                 f"`{r['actual_summary']}` | {'да' if r['correct'] else 'нет'} | {m['oversold_units']} | "
                 f"{m['duplicate_effects']} | {m['wall_ms']:.1f} |")

    if controls:
        L += ["", "## Контрольные прогоны из задания (с. 16–17)", "",
              "| Контроль | " + " | ".join(sorted({c['mode'] for c in controls}, key=modes.index)) + " |",
              "|---|" + "---|" * len({c['mode'] for c in controls})]
        cmodes = sorted({c['mode'] for c in controls}, key=modes.index)
        for name in dict.fromkeys(c["control"] for c in controls):
            cells = []
            for m in cmodes:
                c = next((c for c in controls if c["mode"] == m and c["control"] == name), None)
                if c is None:
                    cells.append("—")
                elif c["passed"]:
                    cells.append("✅")
                else:
                    failed = [x["name"] for x in c["checks"] if not x["passed"]]
                    cells.append("❌ " + "; ".join(failed[:2]) + (" …" if len(failed) > 2 else ""))
            L.append(f"| {name} | " + " | ".join(cells) + " |")
        L.append("\nПодробно по каждой проверке: `controls.json`.")

    fails = [r for r in runs if r["status"] == "ok" and not r["correct"]]
    if fails:
        L += ["", "## Неверные прогоны (журналы в failures/)", ""]
        for r in fails:
            name = _fail_name(r)
            first = (r["mismatches"] or r["metrics"]["invariant_violations"] or ["повторный эффект под одним ключом"])[0]
            L.append(f"- [{name}](failures/{name}.md): {first}")
        _write_failures(out / "failures", fails)
    L += ["", "Файлы: `summary.csv` (одна строка на прогон), `runs.jsonl` (входы, ожидание, факт, полная трасса), "
          "`inputs.json` (склад, последовательности, параметры), `controls.json`."]
    (out / "summary.md").write_text("\n".join(L) + "\n", encoding="utf-8")


def _fail_name(r):
    return f"{r['mode']}_{r['sequence']}_{r['schedule']}_rep{r.get('repeat', 1)}"


def _short(body, n=150):
    s = json.dumps(body, ensure_ascii=False, sort_keys=True)
    return s if len(s) <= n else s[:n] + "…"


def _write_failures(d: Path, fails: list[dict]):
    d.mkdir(parents=True, exist_ok=True)
    for r in fails:
        m = r["metrics"]
        L = [f"# Журнал сбоя: режим {r['mode']}, {r['sequence']}, расписание {r['schedule']}", "",
             f"- ожидаемый итог (эталон): `{r['expected_summary']}`",
             f"- фактический итог: `{r['actual_summary']}`",
             f"- ближайший допустимый порядок эталона: `{' → '.join(r['expected']['serial_order'])}` "
             f"(проверено порядков: {r['serializations_checked']})",
             f"- дефицит: {m['oversold_units']}; резерв<0: {m['negative_reserved_units']}; "
             f"повторных эффектов: {m['duplicate_effects']} ({m['duplicate_units']} ед.)",
             f"- ключи идемпотентности: `{r['key_prefix']}-*`", "",
             "## Расхождения с эталоном", ""]
        L += [f"- {x}" for x in r["mismatches"]] or ["- нет"]
        L += ["", "## Нарушения инвариантов", ""]
        L += [f"- {x}" for x in m["invariant_violations"]] or ["- нет"]
        L += ["", "## Остатки (physical, reserved)", "", "| SKU | ожидалось | факт |", "|---|---|---|"]
        for sku in sorted(r["expected"]["products"]):
            L.append(f"| {sku} | {tuple(r['expected']['products'][sku])} | {tuple(r['actual']['products'].get(sku, ()))} |")
        rw = r["trace"].get("rw_log") or []
        if rw:
            L += ["", "## Порядок чтений и записей", "", "| t, мс | сеанс | действие | объект | значение |",
                  "|---|---|---|---|---|"]
            for e in sorted(rw, key=lambda e: e["t_ms"]):
                L.append(f"| {e['t_ms']} | {e['session'].replace('session-', '')} | {e['action']} | {e['target']} | "
                         f"{e['detail']} |")
        L += ["", "## Запросы", "", "| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |", "|---|---|---|---|---|---|"]
        for x in sorted(r["trace"]["records"], key=lambda x: (x["t_start_ms"] is None, x["t_start_ms"] or 0)):
            L.append(f"| {x['session']} | {x['op_id']} {x['kind']} {_short(x['items'], 70)} | {x['t_start_ms']} | "
                     f"{x['t_end_ms']} | {x['status']} | `{_short(x['body'])}` |")
        L += ["", "Повторить: `python experiments/run_experiments.py --modes "
              f"{r['mode']} --sequences {r['sequence']} --schedules {r['schedule']}`", ""]
        (d / f"{_fail_name(r)}.md").write_text("\n".join(L), encoding="utf-8")
