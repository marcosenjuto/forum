"""Shared fixtures: the normalized tables of the last pipeline run."""
from __future__ import annotations

import pytest

from pipeline import paths
from pipeline.core.run import SPECS
from pipeline.csvio import Row, read_csv


@pytest.fixture(scope="session")
def tables() -> dict[str, list[Row]]:
    """Every normalized CSV, keyed by table name; skips when the pipeline has not run."""
    missing = [name for name in SPECS if not (paths.NORMALIZED_DIR / f"{name}.csv").exists()]
    if missing:
        pytest.skip(f"run `python -m pipeline run core` first (missing: {missing})")
    return {name: read_csv(paths.NORMALIZED_DIR / f"{name}.csv") for name in SPECS}


@pytest.fixture(scope="session")
def issues(tables: dict[str, list[Row]]) -> dict[str, set[str]]:
    """Reported, unfixed violations as `{rule: {key, ...}}`."""
    by_rule: dict[str, set[str]] = {}
    for row in tables["_issues"]:
        by_rule.setdefault(row["regla"], set()).add(row["clave"])
    return by_rule
