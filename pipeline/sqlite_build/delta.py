"""Delta SQL that turns the production databases (Cloudflare D1) into a new build.

    python -m pipeline.sqlite_build.delta OLD_DIR NEW_DIR OUT_DIR [--check]

OLD_DIR is a copy of production with its migrations applied, NEW_DIR a build; both hold
forum.db and forum_text.db and are only read. Writes OUT_DIR/{forum,forum_text}.delta.sql
for `wrangler d1 execute --file`. Exit code: 0 ok, 1 the check failed, 2 cannot generate.

Nothing here names a table; everything is read from the schema:

* Rows are matched by primary key. A table without one is compared as a multiset.
* Surrogate rowids (`rid INTEGER PRIMARY KEY` next to a NOT NULL UNIQUE natural key, not
  referenced by any foreign key) are load order: a row added in the middle renumbers the
  rest of a build. Those rows are matched by the natural key, keep the production rid and
  new ones go after the last. The rid is therefore the one column that may differ from NEW.
* External-content FTS5 indexes do not follow their content, table or view. They are
  compared as (rowid, columns) before and after the row changes, the latter measured on a
  scratch copy of OLD: 'delete' with the old values goes first, the inserts go last.
* Long texts are cut in pieces: D1 rejects statements over 100 KB.

Schemas must match. Ignored as harmless: comments, spacing, letter case, identifier quotes,
creation order, order of the columns in a table, sqlite_* and D1's own tables.
"""
from __future__ import annotations

import argparse
import re
import sqlite3
import sys
import tempfile
from collections.abc import Iterable, Iterator
from contextlib import closing
from dataclasses import dataclass, field
from pathlib import Path

from pipeline import paths

DATABASES = ("forum", "forum_text")
MIGRATIONS_DIR = paths.REPO_ROOT / "api" / "migrations"
CHUNK = 20_000                     # characters per piece of text
SET_BYTES = 60_000                 # short columns that share one UPDATE
D1_STATEMENT_BYTES = 100_000
D1_DAILY_WRITES = 100_000          # free plan, rows written per day, whole account
FTS_PAGE_CHARS = 4_000             # rough text covered by one row of an FTS5 _data table
IGNORED_TABLES = re.compile(r"sqlite_|_cf_|d1_migrations$")

_TOKEN = re.compile(r"""--[^\n]*|/\*.*?\*/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|\w+|[^\s\w]""", re.S)
_WORD = re.compile(r"(?:[^\W_]|[\u0300-\u036f])+")


class DeltaError(Exception):
    """The delta cannot be generated."""


@dataclass
class Table:
    name: str
    columns: list[str]
    key: list[str]                 # columns that identify a row; empty: none
    surrogate: str | None          # rowid column whose value is just load order
    has_rowid_column: bool         # INTEGER PRIMARY KEY
    indexes: list[set[str]]        # words of each index definition (columns and WHERE)
    other_unique: set[str]         # columns of UNIQUE constraints that are not the key

    @property
    def body(self) -> list[str]:
        return [c for c in self.columns if c != self.surrogate]


@dataclass
class Fts:
    name: str
    columns: list[str]
    content: str
    rowid: str
    is_view: bool
    has_docsize: bool


@dataclass
class Statements:
    """SQL with the rows D1 would bill for it (table + indexes, approximate)."""
    sql: list[str] = field(default_factory=list)
    writes: int = 0

    def add(self, sql: str, writes: int) -> None:
        self.sql.append(sql + ";\n")
        self.writes += writes


@dataclass
class Report:
    tables: dict[str, tuple[int, int, int]] = field(default_factory=dict)   # inserted, updated, deleted
    fts: dict[str, tuple[int, int]] = field(default_factory=dict)           # entries added, removed
    writes: int = 0
    statements: int = 0
    oversized: list[str] = field(default_factory=list)                      # start of statements D1 would reject


# ── SQL text ───────────────────────────────────────────────────────────────

def ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def idents(names: Iterable[str]) -> str:
    return ", ".join(map(ident, names))


def literal(value: object) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bytes):
        return f"X'{value.hex()}'"
    if isinstance(value, (int, float)):
        return repr(value)
    # a NUL inside a literal would end the statement
    return "(" + " || char(0) || ".join(map(literal, value.split("\0"))) + ")" if "\0" in value \
        else "'" + value.replace("'", "''") + "'"


def where(columns: Iterable[str], values: Iterable[object]) -> str:
    return " AND ".join(f"{ident(c)} {'IS' if v is None else '='} {literal(v)}" for c, v in zip(columns, values))


def is_long(value: object) -> bool:
    return isinstance(value, str) and len(value) > CHUNK


# ── schema ─────────────────────────────────────────────────────────────────

def _tokens(sql: str, unquote_strings: bool = False) -> list[str]:
    found = []
    for token in _TOKEN.findall(sql):
        if token.startswith(("--", "/*")):
            continue
        if token[0] in '"`[':
            token = token[1:-1].lower()
        elif token[0] != "'":
            token = token.lower()
        elif unquote_strings:
            token = token[1:-1]
        found.append(token)
    return found


def _definition(kind: str, sql: str) -> tuple[str, frozenset[str]]:
    """Comparable form of a CREATE statement: (text outside, set of column/constraint definitions).
    Only a plain table is split in parts: in an index, a view or an FTS table the order matters."""
    virtual = sql[:20].upper().startswith("CREATE VIRTUAL")
    tokens = _tokens(sql, unquote_strings=virtual)
    if kind != "table" or virtual:
        return " ".join(tokens), frozenset()
    outside, parts, depth = [], [[]], 0
    for token in tokens:
        depth -= token == ")"
        if depth == 0:
            outside.append(token)
        elif depth == 1 and token == ",":
            parts.append([])
        else:
            parts[-1].append(token)
        depth += token == "("
    return " ".join(outside), frozenset(" ".join(p) for p in parts)


def _objects(con: sqlite3.Connection, schema: str) -> dict[tuple[str, str], tuple[str, frozenset[str]]]:
    shadow = {row[0] for row in con.execute(
        "SELECT name FROM pragma_table_list WHERE schema = ? AND type = 'shadow'", (schema,))}
    return {(kind, name): _definition(kind, sql) for kind, name, sql in con.execute(
        f"SELECT type, name, sql FROM {schema}.sqlite_master WHERE sql IS NOT NULL")
        if name not in shadow and not IGNORED_TABLES.match(name)}


def _migrations_naming(word: str) -> str:
    files = [p.name for p in sorted(MIGRATIONS_DIR.glob("*.sql"))
             if word in _tokens(p.read_text(encoding="utf-8"))]
    return f"api/migrations: {', '.join(files)}" if files else "ninguna migración de api/migrations lo menciona"


def schema_differences(con: sqlite3.Connection) -> list[str]:
    """What OLD (o) needs to have the schema of NEW (n)."""
    old, new = _objects(con, "o"), _objects(con, "n")
    found = []
    for kind, name in sorted(old.keys() | new.keys()):
        before, after = old.get((kind, name)), new.get((kind, name))
        if before == after:
            continue
        label = f"{kind} {name}"
        if before is None or after is None:
            what = "falta en OLD" if before is None else "está en OLD y no en NEW"
            found.append(f"{label}: {what} ({_migrations_naming(name.lower())})")
            continue
        for what, parts in (("falta en OLD", after[1] - before[1]), ("está en OLD y no en NEW", before[1] - after[1])):
            found += [f"{label}: {what} `{part}` ({_migrations_naming(part.split()[0])})" for part in sorted(parts)]
        if before[0] != after[0]:
            found.append(f"{label}: distinta definición ({_migrations_naming(name.lower())})\n"
                         f"      OLD: {before[0]}\n      NEW: {after[0]}")
    return found


def read_tables(con: sqlite3.Connection) -> list[Table]:
    """Tables of NEW in creation order, which is foreign key order."""
    names = [(name, bool(without_rowid)) for name, without_rowid in con.execute(
        "SELECT m.name, l.wr FROM n.sqlite_master m JOIN pragma_table_list l ON l.name = m.name AND l.schema = 'n' "
        "WHERE m.type = 'table' AND l.type = 'table' ORDER BY m.rowid") if not IGNORED_TABLES.match(name)]
    referenced = {(fk[2].lower(), (fk[4] or "").lower())
                  for name, _ in names for fk in con.execute(f"PRAGMA n.foreign_key_list({ident(name)})")}
    tables = []
    for name, without_rowid in names:
        info = con.execute(f"PRAGMA n.table_info({ident(name)})").fetchall()
        pk = [row[1] for row in sorted(info, key=lambda row: row[5]) if row[5]]
        rowid_column = not without_rowid and len(pk) == 1 and any(row[5] and row[2].upper() == "INTEGER" for row in info)
        required = {row[1] for row in info if row[3]}
        indexes, uniques = [], []
        for _, index, unique, origin, partial in con.execute(f"PRAGMA n.index_list({ident(name)})").fetchall():
            columns = [row[2] for row in con.execute(f"PRAGMA n.index_info({ident(index)})")]
            if origin == "pk" and without_rowid:
                continue            # the table itself
            (sql,) = con.execute("SELECT sql FROM n.sqlite_master WHERE type = 'index' AND name = ?", (index,)).fetchone()
            indexes.append(set(_tokens(sql)) if sql else {c.lower() for c in columns})
            if unique and origin != "pk":
                uniques.append((columns, not partial and required.issuperset(columns)))
        key, surrogate = pk, None
        if rowid_column and not referenced & {(name.lower(), pk[0].lower()), (name.lower(), "")}:
            natural = next((columns for columns, usable in uniques if usable), None)
            if natural:
                key, surrogate = natural, pk[0]
        other = {c for columns, _ in uniques if columns != key for c in columns if c}
        if any(None in columns for columns, _ in uniques):
            raise DeltaError(f"{name}: índice UNIQUE sobre una expresión, no contemplado")
        tables.append(Table(name, [row[1] for row in info], key, surrogate, rowid_column, indexes, other))
    return tables


def read_fts(con: sqlite3.Connection, tables: list[Table]) -> list[Fts]:
    """FTS5 tables with external content of NEW."""
    rowid_columns = {t.name.lower(): t.key[0] if t.surrogate is None else t.surrogate for t in tables if t.has_rowid_column}
    found = []
    for name, sql in con.execute("SELECT name, sql FROM n.sqlite_master WHERE sql LIKE 'CREATE VIRTUAL%' ORDER BY rowid").fetchall():
        tokens = _tokens(sql, unquote_strings=True)
        if "fts5" not in tokens:
            raise DeltaError(f"{name}: tabla virtual que no es FTS5, no contemplada")
        options = {tokens[i - 1]: tokens[i + 1] for i, token in enumerate(tokens) if token == "=" and i + 1 < len(tokens)}
        content = options.get("content", "")
        kind = con.execute("SELECT type FROM pragma_table_list WHERE schema = 'n' AND lower(name) = lower(?)", (content,)).fetchone()
        if kind is None:
            raise DeltaError(f"{name}: FTS5 sin contenido externo, no contemplada")
        fts = Fts(name, [row[1] for row in con.execute(f"PRAGMA n.table_info({ident(name)})")], content,
                  options.get("content_rowid", "rowid"), kind[0] == "view", options.get("columnsize") != "0")
        if not fts.is_view and rowid_columns.get(content.lower(), "").lower() != fts.rowid.lower():
            raise DeltaError(f"{name}: content_rowid tiene que ser la INTEGER PRIMARY KEY de {content}")
        found.append(fts)
    return found


# ── row changes ────────────────────────────────────────────────────────────

def _append_long(out: Statements, table: Table, column: str, value: str, start: int, condition: str) -> None:
    for i in range(start, len(value), CHUNK):
        out.add(f"UPDATE {ident(table.name)} SET {ident(column)} = {ident(column)} || {literal(value[i:i + CHUNK])} "
                f"WHERE {condition}", 1)


def _insert(out: Statements, table: Table, columns: list[str], row: tuple) -> None:
    if not table.key and any(map(is_long, row)):
        raise DeltaError(f"{table.name}: texto de más de {CHUNK} caracteres en una tabla sin clave, no contemplado")
    cells = ", ".join(literal(v[:CHUNK] if is_long(v) else v) for v in row)
    out.add(f"INSERT INTO {ident(table.name)} ({idents(columns)}) VALUES ({cells})", 1 + len(table.indexes))
    for column, value in zip(columns, row):
        if is_long(value):
            _append_long(out, table, column, value, CHUNK, where(table.key, [row[columns.index(k)] for k in table.key]))


def _update(out: Statements, table: Table, changes: dict[str, object], condition: str) -> None:
    def write(cells: dict[str, str]) -> None:
        touched = {c.lower() for c in cells}
        out.add(f"UPDATE {ident(table.name)} SET {', '.join(f'{ident(c)} = {v}' for c, v in cells.items())} WHERE {condition}",
                1 + sum(bool(touched & words) for words in table.indexes))

    pending: dict[str, str] = {}
    size = 0
    for column, value in changes.items():
        if is_long(value):
            write({column: literal(value[:CHUNK])})
            _append_long(out, table, column, value, CHUNK, condition)
            continue
        cell = literal(value)
        if pending and size + len(cell.encode()) > SET_BYTES:
            write(pending)
            pending, size = {}, 0
        pending[column] = cell
        size += len(cell.encode())
    if pending:
        write(pending)


def _difference(con: sqlite3.Connection, table: Table, left: str, right: str) -> Iterator[tuple]:
    """Rows of `left` that `right` does not have; for a table without key, with their count."""
    if table.key:
        select = f"SELECT {idents(table.body)} FROM {{}}.{ident(table.name)}"
    else:
        select = f"SELECT {idents(table.body)}, count(*) FROM {{}}.{ident(table.name)} GROUP BY {idents(table.body)}"
    return con.execute(f"{select.format(left)} EXCEPT {select.format(right)}")


def _keyless_changes(con: sqlite3.Connection, table: Table, deletes: Statements, upserts: Statements) -> tuple[int, int, int]:
    counts: dict[tuple, int] = {}
    for sign, sides in ((-1, ("o", "n")), (1, ("n", "o"))):
        for *row, count in _difference(con, table, *sides):
            counts[tuple(row)] = counts.get(tuple(row), 0) + sign * count
    inserted = deleted = 0
    for row, count in counts.items():
        if count < 0:
            # by value: the implicit rowids of production may not be the ones of the copy
            deletes.add(f"DELETE FROM {ident(table.name)} WHERE rowid IN (SELECT rowid FROM {ident(table.name)} "
                        f"WHERE {where(table.columns, row)} LIMIT {-count})", -count * (1 + len(table.indexes)))
            deleted -= count
        for _ in range(count):
            _insert(upserts, table, table.columns, row)
            inserted += 1
    return inserted, 0, deleted


def _table_changes(con: sqlite3.Connection, table: Table, deletes: Statements, upserts: Statements) -> tuple[int, int, int]:
    if not table.key:
        return _keyless_changes(con, table, deletes, upserts)
    body, at = table.body, [table.body.index(k) for k in table.key]
    gone = {tuple(row[i] for i in at): row for row in _difference(con, table, "o", "n")}
    next_rid = 0
    if table.surrogate:
        (next_rid,) = con.execute(f"SELECT coalesce(max({ident(table.surrogate)}), 0) + 1 FROM o.{ident(table.name)}").fetchone()

    def insert(row: tuple, rid: int | None) -> None:
        if table.surrogate:
            _insert(upserts, table, [table.surrogate, *body], (rid, *row))
        else:
            _insert(upserts, table, body, row)

    def delete(key: tuple) -> None:
        deletes.add(f"DELETE FROM {ident(table.name)} WHERE {where(table.key, key)}", 1 + len(table.indexes))

    inserted = updated = 0
    for row in _difference(con, table, "n", "o").fetchall():
        key = tuple(row[i] for i in at)
        before = gone.pop(key, None)
        if before is None:
            insert(row, next_rid)
            next_rid += 1
            inserted += 1
            continue
        updated += 1
        changes = {c: v for c, v, b in zip(body, row, before) if v != b}
        if table.other_unique & changes.keys():
            # two rows may swap a UNIQUE value: an UPDATE would collide halfway
            rid = con.execute(f"SELECT {ident(table.surrogate)} FROM o.{ident(table.name)} WHERE {where(table.key, key)}"
                              ).fetchone()[0] if table.surrogate else None
            delete(key)
            insert(row, rid)
        else:
            _update(upserts, table, changes, where(table.key, key))
    for key in gone:
        delete(key)
    return inserted, updated, len(gone)


# ── FTS ────────────────────────────────────────────────────────────────────

def _content_difference(con: sqlite3.Connection, fts: Fts, left: str, right: str) -> list[tuple]:
    """Index entries of `left` that `right` lacks, by rowid: (rowid, length, *values). Values only for a
    view: a table is read again by rowid, but a computed rowid would scan the view for every row."""
    columns = idents([fts.rowid, *fts.columns])
    length = " + ".join(f"coalesce(length({ident(c)}), 0)" for c in fts.columns)
    values = f", {idents(fts.columns)}" if fts.is_view else ""
    return con.execute(
        f"SELECT {ident(fts.rowid)}, {length}{values} FROM (SELECT {columns} FROM {left}.{ident(fts.content)} "
        f"EXCEPT SELECT {columns} FROM {right}.{ident(fts.content)}) ORDER BY 1").fetchall()


def _fts_changes(con: sqlite3.Connection, fts: Fts, before: Statements, after: Statements) -> tuple[int, int]:
    """Entries to remove (before the rows change) and to add (after). `main` already has the changes."""
    if fts.is_view:
        repeated = con.execute(f"SELECT {ident(fts.rowid)}, count(*) FROM main.{ident(fts.content)} GROUP BY 1 "
                               f"HAVING count(*) > 1 OR {ident(fts.rowid)} IS NULL LIMIT 3").fetchall()
        if repeated:
            raise DeltaError(f"{fts.name}: {fts.content}.{fts.rowid} repetido o NULL {repeated}")
    counts = []
    for out, command, sides in ((before, True, ("o", "main")), (after, False, ("main", "o"))):
        target = f"INSERT INTO {ident(fts.name)} ({idents([fts.name] * command + ['rowid', *fts.columns])})"
        entries = _content_difference(con, fts, *sides)
        for rowid, length, *values in entries:
            if fts.is_view and length <= CHUNK:
                cells = ["delete"] * command + [rowid, *values]
                sql = f"{target} VALUES ({', '.join(map(literal, cells))})"
            else:
                sql = (f"{target} SELECT {chr(39) + 'delete' + chr(39) + ', ' if command else ''}"
                       f"{idents([fts.rowid, *fts.columns])} FROM {ident(fts.content)} WHERE {ident(fts.rowid)} = {literal(rowid)}")
            out.add(sql, 1 + fts.has_docsize + length // FTS_PAGE_CHARS)
        counts.append(len(entries))
    return counts[1], counts[0]


# ── generate ───────────────────────────────────────────────────────────────

def _read_only(path: Path) -> str:
    if not path.is_file():
        raise DeltaError(f"no existe {path}")
    return path.resolve().as_uri() + "?mode=ro"


def _attach(con: sqlite3.Connection, old: Path, new: Path) -> sqlite3.Connection:
    con.execute("ATTACH ? AS o", (_read_only(old),))
    con.execute("ATTACH ? AS n", (_read_only(new),))
    return con


def _scratch(old: Path, new: Path, folder: str) -> sqlite3.Connection:
    """main: a writable copy of OLD; o and n: OLD and NEW, read only."""
    con = sqlite3.connect((Path(folder) / "copy.db").resolve().as_uri(), uri=True, isolation_level=None)
    with closing(sqlite3.connect(_read_only(old), uri=True)) as source:
        source.backup(con)
    con.execute("PRAGMA journal_mode = OFF")
    con.execute("PRAGMA synchronous = OFF")
    con.execute("PRAGMA cache_size = -200000")
    return _attach(con, old, new)


def require_same_schema(old: Path, new: Path) -> None:
    with closing(_attach(sqlite3.connect("file::memory:", uri=True), old, new)) as con:
        differences = schema_differences(con)
        triggers = [name for (name,) in con.execute("SELECT name FROM n.sqlite_master WHERE type = 'trigger'")]
    if differences:
        raise DeltaError(f"{old.name}: el esquema de OLD no es el de NEW. Aplicar antes la migración a la copia de "
                         "producción:\n  - " + "\n  - ".join(differences))
    if triggers:
        raise DeltaError(f"{old.name}: hay triggers y el delta no los contempla: {', '.join(triggers)}")


def generate(old: Path, new: Path, out_path: Path) -> Report:
    require_same_schema(old, new)
    report = Report()
    fts_deletes, deletes, upserts, fts_inserts = (Statements() for _ in range(4))
    with tempfile.TemporaryDirectory(prefix="forum-delta-") as folder, closing(_scratch(old, new, folder)) as con:
        tables = read_tables(con)
        indexes = read_fts(con, tables)
        by_table = []
        for table in tables:
            own = Statements()
            counts = _table_changes(con, table, own, upserts)
            if any(counts):
                report.tables[table.name] = counts
            by_table.append(own)
        for own in reversed(by_table):          # children first
            deletes.sql += own.sql
            deletes.writes += own.writes
        con.execute("PRAGMA foreign_keys = OFF")
        con.execute("BEGIN")
        for sql in [*deletes.sql, *upserts.sql]:
            con.execute(sql)
        con.execute("COMMIT")
        for fts in indexes:
            counts = _fts_changes(con, fts, fts_deletes, fts_inserts)
            if any(counts):
                report.fts[fts.name] = counts
    groups = (fts_deletes, deletes, upserts, fts_inserts)
    report.writes = sum(g.writes for g in groups)
    with out_path.open("w", encoding="utf-8", newline="\n") as out:
        out.write("PRAGMA defer_foreign_keys = true;\n")
        for sql in (s for g in groups for s in g.sql):
            out.write(sql)
            report.statements += 1
            if len(sql.encode()) > D1_STATEMENT_BYTES:
                report.oversized.append(sql[:80])
    return report


# ── check ──────────────────────────────────────────────────────────────────

def _fts_integrity(con: sqlite3.Connection, fts: Fts) -> str | None:
    try:
        # rank 1: also compare with the external content (the plain check does not)
        con.execute(f"INSERT INTO main.{ident(fts.name)} ({ident(fts.name)}, rank) VALUES ('integrity-check', 1)")
    except sqlite3.DatabaseError as error:
        return str(error)
    return None


def _not_found(con: sqlite3.Connection, fts: Fts) -> list[int]:
    """Entries the delta added that no search by one of their own words returns."""
    con.execute("CREATE TEMP TABLE added (id INTEGER PRIMARY KEY)")
    con.executemany("INSERT INTO added VALUES (?)", ((row[0],) for row in _content_difference(con, fts, "main", "o")))
    lost = []
    for rowid, *values in con.execute(f"SELECT {idents([fts.rowid, *fts.columns])} FROM main.{ident(fts.content)} "
                                      f"WHERE {ident(fts.rowid)} IN (SELECT id FROM added)").fetchall():
        words = sorted({w for v in values if v is not None for w in _WORD.findall(str(v))}, key=lambda w: (-len(w), w))
        if words and not any(con.execute(f"SELECT 1 FROM main.{ident(fts.name)} WHERE {ident(fts.name)} MATCH ? AND rowid = ?",
                                         (f'"{word}"', rowid)).fetchone() for word in words):
            lost.append(rowid)
    con.execute("DROP TABLE added")
    return lost


def check(old: Path, new: Path, sql_path: Path) -> list[str]:
    """Applies the file to a copy of OLD, foreign keys on as in D1; returns what is wrong."""
    require_same_schema(old, new)
    problems = []
    with tempfile.TemporaryDirectory(prefix="forum-delta-") as folder, closing(_scratch(old, new, folder)) as con:
        tables = read_tables(con)
        indexes = read_fts(con, tables)
        for fts in indexes:
            if error := _fts_integrity(con, fts):
                problems.append(f"{fts.name}: ya estaba mal en OLD, antes del delta; hace falta un 'rebuild' ({error})")
        con.execute("PRAGMA foreign_keys = ON")
        try:
            # bytes: text mode would turn a \r\n inside a value into \n
            con.executescript("BEGIN;\n" + sql_path.read_bytes().decode("utf-8") + "\nCOMMIT;")
        except sqlite3.Error as error:
            return [*problems, f"el delta no se aplica: {error}"]
        for table in tables:
            for what, sides in (("sobran o difieren", ("main", "n")), ("faltan o difieren", ("n", "main"))):
                if count := sum(1 for _ in _difference(con, table, *sides)):
                    problems.append(f"{table.name}: {what} {count} filas respecto de NEW")
            if table.surrogate:
                same = " AND ".join(f"a.{ident(k)} = b.{ident(k)}" for k in table.key)
                (moved,) = con.execute(f"SELECT count(*) FROM main.{ident(table.name)} a JOIN o.{ident(table.name)} b ON {same} "
                                       f"WHERE a.{ident(table.surrogate)} <> b.{ident(table.surrogate)}").fetchone()
                if moved:
                    problems.append(f"{table.name}: {moved} filas cambiaron de {table.surrogate}")
        if broken := con.execute("PRAGMA main.foreign_key_check").fetchall():
            problems.append(f"foreign_key_check: {len(broken)} referencias rotas, p. ej. {broken[:3]}")
        if (result := con.execute("PRAGMA main.integrity_check(5)").fetchall()) != [("ok",)]:
            problems.append(f"integrity_check: {result}")
        for fts in indexes:
            if error := _fts_integrity(con, fts):
                problems.append(f"{fts.name}: el índice no coincide con {fts.content} ({error})")
            elif lost := _not_found(con, fts):
                problems.append(f"{fts.name}: la búsqueda no encuentra {len(lost)} filas agregadas, p. ej. rowid {lost[:5]}")
    return problems


# ── command ────────────────────────────────────────────────────────────────

def _print_report(name: str, report: Report) -> None:
    print(f"{name}.delta.sql: {report.statements:,} sentencias, ~{report.writes:,} filas escritas")
    for table, (inserted, updated, deleted) in report.tables.items():
        print(f"  {table:<28}+{inserted} ~{updated} -{deleted}")
    for fts, (added, removed) in report.fts.items():
        print(f"  {fts:<28}+{added} -{removed} (índice de búsqueda)")
    for start in report.oversized:
        print(f"  AVISO: sentencia de más de {D1_STATEMENT_BYTES:,} bytes, D1 la rechaza: {start}…")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline.sqlite_build.delta", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("old", type=Path, metavar="OLD_DIR", help="copia de producción, con las migraciones aplicadas")
    parser.add_argument("new", type=Path, metavar="NEW_DIR", help="base nueva (salida de pipeline.sqlite_build)")
    parser.add_argument("out", type=Path, metavar="OUT_DIR", help="carpeta para los .delta.sql")
    parser.add_argument("--check", action="store_true", help="aplica el delta a una copia temporal de OLD y la compara con NEW")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args.out.mkdir(parents=True, exist_ok=True)
    outputs = {name: args.out / f"{name}.delta.sql" for name in DATABASES}
    for path in outputs.values():               # a failed run must not leave an older delta behind
        path.unlink(missing_ok=True)
    try:
        for name in DATABASES:
            require_same_schema(args.old / f"{name}.db", args.new / f"{name}.db")
        reports = {name: generate(args.old / f"{name}.db", args.new / f"{name}.db", path) for name, path in outputs.items()}
    except DeltaError as error:
        print(f"ERROR {error}")
        return 2
    for name, report in reports.items():
        _print_report(name, report)
    total = sum(report.writes for report in reports.values())
    if total > D1_DAILY_WRITES:
        print(f"AVISO: ~{total:,} filas escritas superan el límite diario gratuito de D1 ({D1_DAILY_WRITES:,})")
    if not args.check:
        return 0
    failed = False
    for name, path in outputs.items():
        problems = check(args.old / f"{name}.db", args.new / f"{name}.db", path)
        failed |= bool(problems)
        print(f"comprobación {name}: " + ("FALLÓ, no aplicar\n  - " + "\n  - ".join(problems) if problems else "ok"))
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
