"""Self-tests of the experiment stand on in-process systems.

O (oracle behind a lock) must be judged correct in all 12 runs and pass every
control from the brief: the checker has no false positives and the oracle
agrees with the brief's literal numbers. A and B contain known defects, which
the checker must detect.
"""
import pytest

from stockguard_lab.backends import CheckThenWriteBackend, NaivePhysicalBackend, OracleBackend
from stockguard_lab.controls import CONTROLS, run_controls
from stockguard_lab.harness import run_one
from stockguard_lab.scenarios import SCHEDULES, SEQUENCES, serial_orders

SEQ = {s.seq_id: s for s in SEQUENCES}
GRID = [(s, sch) for s in SEQUENCES for sch in SCHEDULES]
IDS = [f"{s.seq_id}-{sch}" for s, sch in GRID]


def test_four_sequences_three_schedules():
    assert [s.seq_id for s in SEQUENCES] == ["SEQ1", "SEQ2", "SEQ3", "SEQ4"]
    assert list(SCHEDULES) == ["XY", "YX", "SIG"]
    assert all(set(s.sessions) == {"X", "Y"} for s in SEQUENCES)


def test_signal_schedule_enumerates_all_session_preserving_interleavings():
    s = SEQ["SEQ4"]  # X has 4 events, Y has 2 -> C(6,2) = 15 interleavings
    orders = list(serial_orders(s, "SIG"))
    assert len(orders) == 15
    for o in orders:
        for name in ("X", "Y"):
            assert [op.op_id for op in o if op.session == name] == [op.op_id for op in s.sessions[name]]


@pytest.mark.parametrize("seq,schedule", GRID, ids=IDS)
def test_reference_system_is_always_correct(seq, schedule):
    r = run_one(OracleBackend(), seq, schedule)
    assert r["correct"], r["mismatches"]
    assert r["metrics"]["duplicate_effects"] == 0 and r["metrics"]["oversold_units"] == 0


@pytest.mark.parametrize("name", list(CONTROLS))
def test_oracle_matches_literal_numbers_of_the_brief(name):
    res = next(c for c in run_controls(OracleBackend()) if c["control"] == name)
    assert res["passed"], [x for x in res["checks"] if not x["passed"]]


@pytest.mark.parametrize("seq,schedule", GRID, ids=IDS)
def test_mode_a_is_incorrect_everywhere(seq, schedule):
    assert not run_one(NaivePhysicalBackend(), seq, schedule)["correct"]


@pytest.mark.parametrize("seq_id", ["SEQ1", "SEQ2"])
def test_mode_a_promises_beyond_stock_even_sequentially(seq_id):
    r = run_one(NaivePhysicalBackend(), SEQ[seq_id], "XY")
    assert r["metrics"]["oversold_units"] > 0


@pytest.mark.parametrize("seq_id", ["SEQ1", "SEQ2"])
@pytest.mark.parametrize("schedule", ["XY", "YX"])
def test_mode_b_is_correct_when_sessions_do_not_overlap(seq_id, schedule):
    r = run_one(CheckThenWriteBackend(pause=0.02), SEQ[seq_id], schedule)
    assert r["correct"], r["mismatches"]


@pytest.mark.parametrize("seq_id", ["SEQ1", "SEQ2"])
def test_mode_b_oversells_under_common_start_signal(seq_id):
    r = run_one(CheckThenWriteBackend(pause=0.05), SEQ[seq_id], "SIG")
    assert not r["correct"] and r["metrics"]["oversold_units"] > 0


def test_mode_b_failure_log_shows_both_reads_before_writes():
    r = run_one(CheckThenWriteBackend(pause=0.05), SEQ["SEQ1"], "SIG")
    n1 = [e for e in sorted(r["trace"]["rw_log"], key=lambda e: e["t_ms"]) if e["target"] == "N1"]
    assert [e["action"] for e in n1] == ["read", "read", "write", "write"]
    assert {e["session"] for e in n1[:2]} == {"session-X", "session-Y"}


@pytest.mark.parametrize("backend_cls", [NaivePhysicalBackend, CheckThenWriteBackend], ids=["A", "B"])
@pytest.mark.parametrize("schedule", ["XY", "YX"])
def test_retry_after_lost_response_is_not_idempotent(backend_cls, schedule):
    assert not run_one(backend_cls(pause=0.02), SEQ["SEQ3"], schedule)["correct"]


@pytest.mark.parametrize("backend_cls", [NaivePhysicalBackend, CheckThenWriteBackend], ids=["A", "B"])
@pytest.mark.parametrize("schedule", list(SCHEDULES))
def test_repeated_e1_issues_twice(backend_cls, schedule):
    r = run_one(backend_cls(pause=0.02), SEQ["SEQ4"], schedule)
    assert not r["correct"] and r["metrics"]["duplicate_issues"] > 0


def test_controls_separate_a_from_b():
    a = {c["control"][:5]: c["passed"] for c in run_controls(NaivePhysicalBackend())}
    b = {c["control"][:5]: c["passed"] for c in run_controls(CheckThenWriteBackend(pause=0.05))}
    assert not a["CTL-3"] and not a["CTL-4"]  # physical check accepts both race orders
    assert b["CTL-3"] and b["CTL-4"]          # available check is right when serial
    assert not b["CTL-5"]                     # ...but loses the common-signal race
    assert not a["CTL-6"] and not b["CTL-6"]  # no replay protection
