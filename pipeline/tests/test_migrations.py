"""api/migrations/*.sql take a database of the previous schema to exactly api/schema.sql.

The previous schema is rebuilt from the current one by undoing what each
migration adds (DROP TABLE / DROP INDEX / ALTER TABLE … DROP COLUMN, newest
first); then every migration is applied in order and the result must have the
same tables, columns (name, type, NOT NULL, default, key, order), foreign keys
and indexes as a database created from schema.sql.
"""
from __future__ import annotations

import re
import sqlite3
from pathlib import Path

import pytest

from pipeline import paths
from pipeline.sqlite_build.build import SCHEMA_PATH, split_schema

MIGRATIONS = sorted((paths.REPO_ROOT / "api" / "migrations").glob("*.sql"))
_ADD_COLUMN = re.compile(r"ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)", re.I)
_CREATE_TABLE = re.compile(r"CREATE\s+TABLE\s+(\w+)", re.I)
_CREATE_INDEX = re.compile(r"CREATE\s+(?:UNIQUE\s+)?INDEX\s+(\w+)", re.I)


def _statements(path: Path) -> list[str]:
    tables, indexes = split_schema(path.read_text(encoding="utf-8"))
    order = {statement: path.read_text(encoding="utf-8").find(statement.splitlines()[0]) for statement in tables + indexes}
    return sorted(tables + indexes, key=order.__getitem__)


def _current() -> sqlite3.Connection:
    """A database of schema.sql. Trailing `-- comments` are dropped: SQLite's DROP COLUMN edits the
    stored CREATE text and trips on them (the shapes compared below do not include the text)."""
    con = sqlite3.connect(":memory:")
    tables, indexes = split_schema(SCHEMA_PATH.read_text(encoding="utf-8"))
    for statement in [*tables, *indexes]:
        con.execute(re.sub(r"--[^\n]*", "", statement))
    return con


def _undo(con: sqlite3.Connection, statements: list[str]) -> None:
    for statement in reversed(statements):
        if match := _CREATE_INDEX.match(statement):
            con.execute(f"DROP INDEX {match[1]}")
        elif match := _CREATE_TABLE.match(statement):
            con.execute(f"DROP TABLE {match[1]}")
        elif match := _ADD_COLUMN.match(statement):
            con.execute(f"ALTER TABLE {match[1]} DROP COLUMN {match[2]}")
        else:
            raise AssertionError(f"the test does not know how to undo: {statement[:60]}")


def _shape(con: sqlite3.Connection) -> dict[str, object]:
    shape: dict[str, object] = {}
    for (table,) in con.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' "
                                "AND name NOT LIKE '%_fts%' ORDER BY name"):
        shape[table] = {
            "columns": con.execute(f'PRAGMA table_info("{table}")').fetchall(),
            "foreign_keys": sorted(row[2:5] for row in con.execute(f'PRAGMA foreign_key_list("{table}")')),
            "indexes": sorted((row[1], row[2], row[4],
                               tuple(c[2] for c in con.execute(f'PRAGMA index_info("{row[1]}")')))
                              for row in con.execute(f'PRAGMA index_list("{table}")')),
        }
    return shape


@pytest.mark.skipif(not MIGRATIONS, reason="no migrations")
def test_migrations_lead_from_the_previous_schema_to_schema_sql():
    expected = _shape(_current())
    con = _current()
    for path in reversed(MIGRATIONS):
        _undo(con, _statements(path))
    before = _shape(con)
    assert before != expected
    for path in MIGRATIONS:
        con.executescript(path.read_text(encoding="utf-8"))
    assert _shape(con) == expected


def test_new_columns_are_the_last_of_their_table():
    """ALTER TABLE ADD COLUMN appends: schema.sql must declare them last too, or the shapes differ."""
    con = _current()
    for path in MIGRATIONS:
        added: dict[str, list[str]] = {}
        for table, column in _ADD_COLUMN.findall(path.read_text(encoding="utf-8")):
            added.setdefault(table, []).append(column)
        for table, columns in added.items():
            names = [row[1] for row in con.execute(f'PRAGMA table_info("{table}")')]
            assert names[-len(columns):] == columns, table
