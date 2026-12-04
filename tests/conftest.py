"""Shared fixtures.

Integration tests (marker `backend`) talk to the real StockGuard backend and
run only when STOCKGUARD_BASE_URL is set, e.g.

    STOCKGUARD_BASE_URL=http://127.0.0.1:8000 python -m pytest tests -v

Each test resets demo data via POST /api/demo/reset and uses fresh
Idempotency-Keys, so tests are independent of each other and of order.
"""
from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "experiments"))

from stockguard_lab.backends import BackendUnavailable, HttpBackend, load_products  # noqa: E402


def pytest_configure(config):
    config.addinivalue_line("markers", "backend: needs the real backend (STOCKGUARD_BASE_URL)")


@pytest.fixture(scope="session")
def products():
    return load_products()


@pytest.fixture(scope="session")
def _api_session():
    url = os.environ.get("STOCKGUARD_BASE_URL")
    if not url:
        pytest.skip("STOCKGUARD_BASE_URL not set: real backend integration tests skipped")
    api = HttpBackend(url)
    try:
        api.ping()
    except BackendUnavailable as e:
        pytest.fail(f"STOCKGUARD_BASE_URL is set but backend is unreachable: {e}")
    return api


@pytest.fixture
def api(_api_session):
    _api_session.reset()
    return _api_session


@pytest.fixture
def key():
    """Factory of fresh idempotency keys (a new key for each new action)."""
    return lambda: f"pytest-{uuid.uuid4()}"
