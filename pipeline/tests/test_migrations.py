"""api/migrations/*.sql take a database of the previous schema to exactly api/schema.sql.

The previous schema is rebuilt from the current one by undoing what each
migration adds (DROP TABLE / DROP INDEX / ALTER TABLE … DROP COLUMN, newest
first) and creating again what it drops; then every migration is applied in order
and the result must have the same tables, columns (name, type, NOT NULL, default,
key, order), foreign keys, indexes, views and search tables as a database created
from schema.sql.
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
_CREATE_TABLE = re.compile(r"CREATE\s+(?:VIRTUAL\s+)?TABLE\s+(\w+)", re.I)
_CREATE_VIEW = re.compile(r"CREATE\s+VIEW\s+(\w+)", re.I)
_DROP = re.compile(r"DROP\s+(?:TABLE|INDEX)\s+(\w+)", re.I)
_NO_SCHEMA_CHANGE = re.compile(r"INSERT\s+INTO|PRAGMA\s+optimize", re.I)

#: Definition of what a migration drops, as it was in production.
DROPPED = {
    "proyectos_fts": "CREATE VIRTUAL TABLE proyectos_fts USING fts5 (titulo, autor, content = 'proyectos', "
                     "content_rowid = 'rid', tokenize = 'unicode61 remove_diacritics 2', detail = 'column')",
    "intervenciones_anio": "CREATE INDEX intervenciones_anio ON intervenciones (anio, fecha)",
    "proyectos_anio": "CREATE INDEX proyectos_anio ON proyectos (anio, fecha)",
    "votaciones_anio": "CREATE INDEX votaciones_anio ON votaciones (anio, fecha_hora)",
    "reuniones_anio": "CREATE INDEX reuniones_anio ON reuniones (anio, inicio)",
    "personas_bloque": "CREATE INDEX personas_bloque ON personas (bloque_id)",
    "personas_distrito": "CREATE INDEX personas_distrito ON personas (distrito_id)",
    "leyes_numero": "CREATE INDEX leyes_numero ON leyes (ley_numero)",
}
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


def _previous() -> sqlite3.Connection:
    con = _current()
    for path in reversed(MIGRATIONS):
        _undo(con, _statements(path))
    return con


def _undo(con: sqlite3.Connection, statements: list[str]) -> None:
    for statement in reversed(statements):
        if match := _CREATE_INDEX.match(statement):
            con.execute(f"DROP INDEX {match[1]}")
        elif match := _CREATE_TABLE.match(statement):
            con.execute(f"DROP TABLE {match[1]}")
        elif match := _CREATE_VIEW.match(statement):
            con.execute(f"DROP VIEW {match[1]}")
        elif match := _DROP.match(statement):
            con.execute(DROPPED[match[1]])
        elif _NO_SCHEMA_CHANGE.match(statement):
            pass
        elif match := _ADD_COLUMN.match(statement):
            con.execute(f"ALTER TABLE {match[1]} DROP COLUMN {match[2]}")
        else:
            raise AssertionError(f"the test does not know how to undo: {statement[:60]}")


def _shape(con: sqlite3.Connection) -> dict[str, object]:
    shape: dict[str, object] = {"views and search tables": sorted(
        (kind, name, re.sub(r"\s+|--[^\n]*", "", sql)) for kind, name, sql in con.execute(
            "SELECT type, name, sql FROM sqlite_master WHERE type = 'view' OR sql LIKE 'CREATE VIRTUAL%'"))}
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
    con = _previous()
    before = _shape(con)
    assert before != expected
    for path in MIGRATIONS:
        con.executescript(path.read_text(encoding="utf-8"))
    assert _shape(con) == expected


def _load_proyectos(con: sqlite3.Connection) -> None:
    # rid in load order; dates that do not follow the ids, repeated ones and one missing.
    dates = ["2024-05-02", "2023-01-10", "2024-05-02", None, "2008-03-03", "2024-05-02"]
    con.executemany("INSERT INTO proyectos (rid, proyecto_id, expediente, tipo, titulo, fecha, autor) VALUES (?, ?, 'x', 'LEY', ?, ?, ?)",
                    [(i, f"HCDN{90000 + i:06d}", "Régimen común" + " de educación" * (i % 2), date, "PÉREZ, ANA" if i > 2 else None)
                     for i, date in enumerate(dates, 1)])


@pytest.mark.parametrize("match", ["regimen", "educacion", "titulo : (edu*) AND autor : (perez)", "ana", "zzz"])
def test_migrated_search_finds_the_same_in_list_order(match):
    migrated, rebuilt = _previous(), _current()
    _load_proyectos(migrated)
    _load_proyectos(rebuilt)
    migrated.execute("INSERT INTO proyectos_fts (proyectos_fts) VALUES ('rebuild')")
    rebuilt.execute("INSERT INTO proyectos_busqueda_fts (proyectos_busqueda_fts) VALUES ('rebuild')")
    expected = [row[0] for row in migrated.execute(
        "SELECT proyecto_id FROM proyectos WHERE rid IN (SELECT rowid FROM proyectos_fts WHERE proyectos_fts MATCH ?) "
        "ORDER BY fecha DESC, proyecto_id DESC", (match,))]
    migrated.commit()
    for path in MIGRATIONS:
        migrated.executescript(path.read_text(encoding="utf-8"))
    for con in (migrated, rebuilt):
        assert [row[0] for row in con.execute(
            "SELECT printf('HCDN%06d', rowid % 1000000) FROM proyectos_busqueda_fts WHERE proyectos_busqueda_fts MATCH ? "
            "ORDER BY rowid DESC", (match,))] == expected


def test_the_search_migration_works_with_the_published_api():
    """0005 goes before the deploy: it must not take away anything the previous API reads."""
    con = _previous()
    for path in MIGRATIONS:
        if path.name < "0006":
            con.executescript(path.read_text(encoding="utf-8"))
    names = {row[0] for row in con.execute("SELECT name FROM sqlite_master")}
    assert DROPPED.keys() <= names
    assert {"proyectos_busqueda", "proyectos_busqueda_fts", "votaciones_sin_quorum"} <= names


def test_the_political_dynamics_migration_only_adds():
    """0007 goes before the delta and the deploy: the published API keeps everything it reads."""
    con = _previous()
    for path in MIGRATIONS:
        if path.name < "0007":
            con.executescript(path.read_text(encoding="utf-8"))
    before = _shape(con)
    con.executescript(next(p for p in MIGRATIONS if p.name.startswith("0007")).read_text(encoding="utf-8"))
    after = _shape(con)
    assert {"gobiernos", "votacion_dinamica", "bloque_apoyo_anual"} == after.keys() - before.keys()
    assert {name: after[name] for name in before} == before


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
