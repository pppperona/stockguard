"""Sequences (loaded from experiments/inputs/sequences.json) and the three schedules.

Per the BusinessTech brief (p. 18): every sequence has two sessions, X and Y;
events inside a session keep their order. Schedules:

  XY   all events of X, then all events of Y;
  YX   all events of Y, then all events of X;
  SIG  both sessions wait for a common start signal (threading.Barrier) and
       run concurrently, each one sequentially.

Admissible serial orders used by the oracle: XY -> one order, YX -> one order,
SIG -> every interleaving (merge) of the two sessions that keeps each
session's own order.
"""
from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Iterator

INPUTS_DIR = Path(__file__).resolve().parents[1] / "inputs"
DEFAULT_SEQUENCES_FILE = INPUTS_DIR / "sequences.json"

SCHEDULES = {
    "XY": "X перед Y",
    "YX": "Y перед X",
    "SIG": "оба сеанса ждут общего сигнала",
}


@dataclass
class Op:
    op_id: str
    session: str
    kind: str                # create | issue | cancel
    ref: str                 # order name inside the run
    key: str                 # logical idempotency key name
    items: list | None = None
    note: str = ""


@dataclass
class Sequence:
    seq_id: str
    title: str
    note: str
    sessions: dict[str, list[Op]] = field(default_factory=dict)

    def ops(self) -> list[Op]:
        return [op for ops in self.sessions.values() for op in ops]

    def to_dict(self):
        return {"id": self.seq_id, "title": self.title, "note": self.note,
                "sessions": {s: [asdict(o) for o in ops] for s, ops in self.sessions.items()}}


def load_sequences(path: str | Path | None = None) -> list[Sequence]:
    path = Path(path or os.environ.get("STOCKGUARD_SEQUENCES_FILE") or DEFAULT_SEQUENCES_FILE)
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    out = []
    for s in raw["sequences"]:
        sessions = {}
        for name in ("X", "Y"):
            sessions[name] = [Op(op_id=f"{name}{i + 1}", session=name, kind=e["op"], ref=e["ref"], key=e["key"],
                                 items=e.get("items"), note=e.get("note", ""))
                              for i, e in enumerate(s["sessions"][name])]
        out.append(Sequence(s["id"], s["title"], s.get("note", ""), sessions))
    return out


def _merges(a: list, b: list) -> Iterator[list]:
    if not a:
        yield list(b)
        return
    if not b:
        yield list(a)
        return
    for rest in _merges(a[1:], b):
        yield [a[0], *rest]
    for rest in _merges(a, b[1:]):
        yield [b[0], *rest]


def serial_orders(seq: Sequence, schedule: str) -> Iterator[list[Op]]:
    x, y = seq.sessions["X"], seq.sessions["Y"]
    if schedule == "XY":
        yield x + y
    elif schedule == "YX":
        yield y + x
    elif schedule == "SIG":
        yield from _merges(x, y)
    else:
        raise ValueError(schedule)


SEQUENCES = load_sequences()
